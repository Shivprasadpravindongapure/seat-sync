const db = require('../config/db');
const { redis, getHoldKeys } = require('../config/redis');

const PRICE_PER_LEG = Number(process.env.PRICE_PER_LEG || 250);

async function confirmBooking(req, res) {
  const idempotencyKey = req.headers['idempotency-key'] || req.headers['Idempotency-Key'];
  if (!idempotencyKey || String(idempotencyKey).trim().length === 0) {
    return res.status(400).json({ error: 'Idempotency-Key header is required.' });
  }

  const idemKeyStr = String(idempotencyKey).trim().slice(0, 120);
  const redisIdemKey = `idem:${idemKeyStr}`;

  try {
    // Fast-path: Check Redis idempotency cache
    const cachedReceipt = await redis.get(redisIdemKey);
    if (cachedReceipt) {
      const parsed = JSON.parse(cachedReceipt);
      return res.status(200).json({ ...parsed, idempotentReplay: true });
    }

    // Also check PostgreSQL in case Redis cache was evicted
    const existingByKey = await db.query(
      `SELECT b.*, s.seat_number
       FROM bookings b
       JOIN seats s ON s.id = b.seat_id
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

    // Verify Redis hold ownership on all legs
    const holdKeys = getHoldKeys(seatId, fromOrder, toOrder);
    const owners = await redis.mget(holdKeys);
    const allOwnedByUser = owners.length > 0 && owners.every((owner) => owner === userId);
    if (!allOwnedByUser) {
      return res.status(409).json({
        error: 'Seat hold expired or is held by another user. Please re-select the seat.',
      });
    }

    // PostgreSQL ACID Transaction with pessimistic row lock
    const client = await db.pool.connect();
    let committedBooking = null;
    let isReplay = false;

    try {
      await client.query('BEGIN');

      const seatLockRes = await client.query(
        'SELECT id, seat_number FROM seats WHERE id = $1 FOR UPDATE',
        [seatId]
      );
      if (seatLockRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Seat not found.' });
      }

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
        // Check if it was actually a concurrent duplicate with the SAME idempotency_key
        const sameKeyRes = await client.query(
          `SELECT b.*, s.seat_number
           FROM bookings b
           JOIN seats s ON s.id = b.seat_id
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

      const amount = (toOrder - fromOrder) * PRICE_PER_LEG;
      const insertRes = await client.query(
        `INSERT INTO bookings (seat_id, user_id, from_order, to_order, amount, payment_status, idempotency_key, status)
         VALUES ($1, $2, $3, $4, $5, 'PAID', $6, 'CONFIRMED')
         ON CONFLICT (idempotency_key) DO NOTHING
         RETURNING *`,
        [seatId, userId, fromOrder, toOrder, amount, idemKeyStr]
      );

      if (insertRes.rows.length === 0) {
        // Concurrent double-click won the race on the same idempotency_key
        await client.query('ROLLBACK');
        const replayRes = await db.query(
          `SELECT b.*, s.seat_number
           FROM bookings b
           JOIN seats s ON s.id = b.seat_id
           WHERE b.idempotency_key = $1`,
          [idemKeyStr]
        );
        committedBooking = replayRes.rows[0];
        isReplay = true;
      } else {
        await client.query('COMMIT');
        committedBooking = {
          ...insertRes.rows[0],
          seat_number: seatLockRes.rows[0].seat_number,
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
      // Release Redis leg locks now that PostgreSQL is committed
      if (holdKeys.length > 0) {
        await redis.del(...holdKeys);
      }

      const io = req.app.get('io');
      if (io) {
        io.emit('seat_updated', {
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
    const [logsRes, stationsRes] = await Promise.all([
      db.query(`
        SELECT
          b.id,
          b.seat_id,
          s.seat_number,
          b.user_id,
          b.from_order,
          b.to_order,
          b.amount,
          b.payment_status,
          b.idempotency_key,
          b.status,
          b.created_at
        FROM bookings b
        JOIN seats s ON s.id = b.seat_id
        ORDER BY b.created_at DESC
        LIMIT 200
      `),
      db.query('SELECT name, stop_order FROM stations ORDER BY stop_order ASC'),
    ]);

    const stationMap = {};
    for (const st of stationsRes.rows) {
      stationMap[st.stop_order] = st.name;
    }

    const seatCounts = {};
    for (const row of logsRes.rows) {
      seatCounts[row.seat_number] = (seatCounts[row.seat_number] || 0) + 1;
    }

    const bookings = logsRes.rows.map((b) => ({
      ...b,
      from_station: stationMap[b.from_order] || `Stop ${b.from_order}`,
      to_station: stationMap[b.to_order] || `Stop ${b.to_order}`,
      is_reused_seat: seatCounts[b.seat_number] > 1,
    }));

    const reusedSeats = Object.entries(seatCounts)
      .filter(([, count]) => count > 1)
      .map(([seatNumber, count]) => ({ seatNumber, segmentsCount: count }));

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

    // Clear all hold:seat:* and idem:* keys safely with SCAN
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
