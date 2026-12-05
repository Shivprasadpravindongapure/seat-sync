const db = require('../config/db');
const { redis, getHoldKeys } = require('../config/redis');
const { getPoliciesMap } = require('./seatController');

async function confirmBooking(req, res) {
  const idempotencyKey = req.headers['idempotency-key'] || req.headers['Idempotency-Key'];
  if (!idempotencyKey || String(idempotencyKey).trim().length === 0) {
    return res.status(400).json({ error: 'Idempotency-Key header is required.' });
  }

  const idemKeyStr = String(idempotencyKey).trim().slice(0, 120);
  const redisIdemKey = `idem:${idemKeyStr}`;

  try {
    const cachedReceipt = await redis.get(redisIdemKey);
    if (cachedReceipt) {
      const parsed = JSON.parse(cachedReceipt);
      return res.status(200).json({ ...parsed, idempotentReplay: true });
    }

    const existingByKey = await db.query(
      `SELECT b.*, s.seat_number, bu.bus_number, bu.bus_name
       FROM bookings b
       JOIN seats s ON s.id = b.seat_id
       JOIN buses bu ON bu.id = b.bus_id
       WHERE b.idempotency_key = $1`,
      [idemKeyStr]
    );
    if (existingByKey.rows.length > 0) {
      const payload = { success: true, booking: existingByKey.rows[0] };
      await redis.set(redisIdemKey, JSON.stringify(payload), 'EX', 86400);
      return res.status(200).json({ ...payload, idempotentReplay: true });
    }

    const seatId = Number(req.body.seatId);
    const fromOrder = Number(req.body.fromOrder);
    const toOrder = Number(req.body.toOrder);
    const boardingPoint = req.body.boardingPoint ? String(req.body.boardingPoint).slice(0, 200) : null;
    const droppingPoint = req.body.droppingPoint ? String(req.body.droppingPoint).slice(0, 200) : null;
    const paymentMethod = req.body.paymentMethod ? String(req.body.paymentMethod).slice(0, 40) : 'UPI';
    const paymentId = req.body.paymentId
      ? String(req.body.paymentId).slice(0, 100)
      : `pay_${Date.now().toString(36)}`;
    const userId = String(req.user.id);

    if (
      !Number.isInteger(seatId) ||
      !Number.isInteger(fromOrder) ||
      !Number.isInteger(toOrder) ||
      fromOrder < 1 ||
      fromOrder >= toOrder
    ) {
      return res.status(400).json({ error: 'Valid seatId, fromOrder, and toOrder are required.' });
    }

    const holdKeys = getHoldKeys(seatId, fromOrder, toOrder);
    const owners = await redis.mget(holdKeys);
    const allOwnedByUser = owners.length > 0 && owners.every((owner) => owner === userId);
    if (!allOwnedByUser) {
      return res.status(409).json({
        error: 'Seat hold expired or is held by another user. Please re-select the seat.',
      });
    }

    const policies = await getPoliciesMap();
    const client = await db.pool.connect();
    let committedBooking = null;
    let isReplay = false;

    try {
      await client.query('BEGIN');

      const seatLockRes = await client.query(
        `SELECT s.id, s.seat_number, s.bus_id, bu.price_per_leg, bu.bus_number, bu.bus_name
         FROM seats s
         JOIN buses bu ON bu.id = s.bus_id
         WHERE s.id = $1 FOR UPDATE OF s`,
        [seatId]
      );
      if (seatLockRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Seat not found.' });
      }

      const seatRow = seatLockRes.rows[0];
      const overlapRes = await client.query(
        `SELECT id FROM bookings
         WHERE seat_id = $1
           AND status = 'CONFIRMED'
           AND from_order < $3
           AND to_order > $2
         LIMIT 1`,
        [seatId, fromOrder, toOrder]
      );

      if (overlapRes.rows.length > 0) {
        const sameKeyRes = await client.query(
          `SELECT b.*, s.seat_number, bu.bus_number, bu.bus_name
           FROM bookings b
           JOIN seats s ON s.id = b.seat_id
           JOIN buses bu ON bu.id = b.bus_id
           WHERE b.idempotency_key = $1`,
          [idemKeyStr]
        );
        await client.query('ROLLBACK');
        if (sameKeyRes.rows.length > 0) {
          const payload = { success: true, booking: sameKeyRes.rows[0] };
          await redis.set(redisIdemKey, JSON.stringify(payload), 'EX', 86400);
          return res.status(200).json({ ...payload, idempotentReplay: true });
        }
        return res.status(409).json({
          error: 'Seat was already booked for an overlapping segment.',
        });
      }

      const numLegs = toOrder - fromOrder;
      const baseFare = numLegs * Number(seatRow.price_per_leg);
      const convenienceFee = Number(policies.convenience_fee || 0);
      const gstAmount = Math.round((baseFare * Number(policies.gst_percent || 0)) / 100);
      const grandTotal = baseFare + convenienceFee + gstAmount;

      const insertRes = await client.query(
        `INSERT INTO bookings (
           bus_id, seat_id, user_id, from_order, to_order,
           boarding_point, dropping_point, amount, payment_method,
           payment_id, payment_status, idempotency_key, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'PAID', $11, 'CONFIRMED')
         ON CONFLICT (idempotency_key) DO NOTHING
         RETURNING *`,
        [
          seatRow.bus_id,
          seatId,
          userId,
          fromOrder,
          toOrder,
          boardingPoint,
          droppingPoint,
          grandTotal,
          paymentMethod,
          paymentId,
          idemKeyStr,
        ]
      );

      if (insertRes.rows.length === 0) {
        await client.query('ROLLBACK');
        const replayRes = await db.query(
          `SELECT b.*, s.seat_number, bu.bus_number, bu.bus_name
           FROM bookings b
           JOIN seats s ON s.id = b.seat_id
           JOIN buses bu ON bu.id = b.bus_id
           WHERE b.idempotency_key = $1`,
          [idemKeyStr]
        );
        committedBooking = replayRes.rows[0];
        isReplay = true;
      } else {
        await client.query('COMMIT');
        committedBooking = {
          ...insertRes.rows[0],
          seat_number: seatRow.seat_number,
          bus_number: seatRow.bus_number,
          bus_name: seatRow.bus_name,
        };
      }
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    const responsePayload = { success: true, booking: committedBooking };
    await redis.set(redisIdemKey, JSON.stringify(responsePayload), 'EX', 86400);

    if (!isReplay) {
      if (holdKeys.length > 0) {
        await redis.del(...holdKeys);
      }

      const io = req.app.get('io');
      if (io) {
        io.emit('seat_updated', {
          busId: committedBooking.bus_id,
          seatId,
          seatNumber: committedBooking.seat_number,
          fromOrder,
          toOrder,
          status: 'BOOKED',
          userId,
        });
      }
    }

    return res.status(200).json({ ...responsePayload, idempotentReplay: isReplay });
  } catch (err) {
    console.error('[Bookings:confirm] Error:', err);
    return res.status(500).json({ error: 'Booking confirmation failed' });
  }
}

async function getBookingLogs(req, res) {
  try {
    const logsRes = await db.query(`
      SELECT
        b.id,
        b.bus_id,
        bu.bus_number,
        bu.bus_name,
        bu.bus_type,
        r.name AS route_name,
        b.seat_id,
        s.seat_number,
        b.user_id,
        b.from_order,
        b.to_order,
        st_from.name AS from_station,
        st_to.name AS to_station,
        b.boarding_point,
        b.dropping_point,
        b.amount,
        b.payment_method,
        b.payment_id,
        b.payment_status,
        b.idempotency_key,
        b.status,
        b.created_at
      FROM bookings b
      JOIN seats s ON s.id = b.seat_id
      JOIN buses bu ON bu.id = b.bus_id
      JOIN routes r ON r.id = bu.route_id
      LEFT JOIN stations st_from ON st_from.route_id = bu.route_id AND st_from.stop_order = b.from_order
      LEFT JOIN stations st_to ON st_to.route_id = bu.route_id AND st_to.stop_order = b.to_order
      ORDER BY b.created_at DESC
      LIMIT 200
    `);

    const seatCounts = {};
    for (const row of logsRes.rows) {
      const key = `${row.bus_number}:${row.seat_number}`;
      seatCounts[key] = (seatCounts[key] || 0) + 1;
    }

    const bookings = logsRes.rows.map((b) => {
      const key = `${b.bus_number}:${b.seat_number}`;
      return {
        ...b,
        from_station: b.from_station || `Stop ${b.from_order}`,
        to_station: b.to_station || `Stop ${b.to_order}`,
        is_reused_seat: seatCounts[key] > 1,
      };
    });

    const reusedSeats = Object.entries(seatCounts)
      .filter(([, count]) => count > 1)
      .map(([seatKey, count]) => ({ seatKey, segmentsCount: count }));

    return res.json({
      bookings,
      stats: {
        totalBookings: bookings.length,
        distinctSeatsBooked: Object.keys(seatCounts).length,
        reusedSeatsCount: reusedSeats.length,
        reusedSeats,
      },
    });
  } catch (err) {
    console.error('[Bookings:logs] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load booking logs' });
  }
}

async function resetDemo(req, res) {
  try {
    await db.query('TRUNCATE TABLE bookings');

    const patterns = ['hold:seat:*', 'idem:*'];
    for (const pattern of patterns) {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
        cursor = nextCursor;
        if (keys.length > 0) {
          await redis.del(...keys);
        }
      } while (cursor !== '0');
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('seat_updated', { status: 'RESET' });
    }

    return res.json({ success: true, message: 'All bookings and active holds cleared.' });
  } catch (err) {
    console.error('[Admin:resetDemo] Error:', err.message);
    return res.status(500).json({ error: 'Failed to reset demo data' });
  }
}

module.exports = {
  confirmBooking,
  getBookingLogs,
  resetDemo,
};
