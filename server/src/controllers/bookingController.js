const crypto = require('crypto');
const db = require('../config/db');
const { redis, normalizeDate, getHoldKeys } = require('../config/redis');
const { getPoliciesMap, notifyWaitlistIfAny } = require('./seatController');
const { sendTicketEmail } = require('../utils/mailer');

function generatePnr() {
  return `SS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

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
      `SELECT b.*, s.seat_number, bu.bus_number, bu.bus_name, bu.mode
       FROM bookings b
       JOIN seats s ON s.id = b.seat_id
       JOIN buses bu ON bu.id = b.bus_id
       WHERE b.idempotency_key = $1 OR b.idempotency_key LIKE $2`,
      [idemKeyStr, `${idemKeyStr}::%`]
    );
    if (existingByKey.rows.length > 0) {
      const payload = {
        success: true,
        booking: existingByKey.rows[0],
        bookings: existingByKey.rows,
      };
      await redis.set(redisIdemKey, JSON.stringify(payload), 'EX', 86400);
      return res.status(200).json({ ...payload, idempotentReplay: true });
    }

    const rawSeatIds = Array.isArray(req.body.seatIds)
      ? req.body.seatIds.map(Number)
      : req.body.seatId
      ? [Number(req.body.seatId)]
      : [];
    const seatIds = [...new Set(rawSeatIds)].filter((id) => Number.isInteger(id) && id > 0);

    const fromOrder = Number(req.body.fromOrder);
    const toOrder = Number(req.body.toOrder);
    const travelDate = normalizeDate(req.body.travelDate);
    const boardingPoint = req.body.boardingPoint ? String(req.body.boardingPoint).slice(0, 200) : null;
    const droppingPoint = req.body.droppingPoint ? String(req.body.droppingPoint).slice(0, 200) : null;
    const passengerDetails = req.body.passengerDetails ? req.body.passengerDetails : null;
    const paymentMethod = req.body.paymentMethod ? String(req.body.paymentMethod).slice(0, 40) : 'UPI';
    const paymentId = req.body.paymentId
      ? String(req.body.paymentId).slice(0, 100)
      : `pay_${Date.now().toString(36)}`;
    const userId = String(req.user.id);

    if (
      seatIds.length === 0 ||
      seatIds.length > 6 ||
      !Number.isInteger(fromOrder) ||
      !Number.isInteger(toOrder) ||
      fromOrder < 1 ||
      fromOrder >= toOrder
    ) {
      return res.status(400).json({ error: 'Valid seatId(s), fromOrder, and toOrder are required.' });
    }

    // Verify Redis hold ownership for every seat & leg
    const allHoldKeys = [];
    for (const sid of seatIds) {
      allHoldKeys.push(...getHoldKeys(sid, fromOrder, toOrder, travelDate));
    }
    const owners = await redis.mget(allHoldKeys);
    const allOwnedByUser = owners.length > 0 && owners.every((owner) => owner === userId);
    if (!allOwnedByUser) {
      return res.status(409).json({
        error: 'Seat hold expired or is held by another user. Please re-select the seat.',
      });
    }

    const policies = await getPoliciesMap();
    const client = await db.pool.connect();
    const committedBookings = [];
    let isReplay = false;

    try {
      await client.query('BEGIN');

      const seatLockRes = await client.query(
        `SELECT s.id, s.seat_number, s.bus_id, bu.price_per_leg, bu.bus_number, bu.bus_name, bu.mode
         FROM seats s
         JOIN buses bu ON bu.id = s.bus_id
         WHERE s.id = ANY($1::int[])
         ORDER BY s.id ASC
         FOR UPDATE OF s`,
        [seatIds]
      );
      if (seatLockRes.rows.length !== seatIds.length) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'One or more seats not found.' });
      }

      const overlapRes = await client.query(
        `SELECT id FROM bookings
         WHERE seat_id = ANY($1::int[])
           AND travel_date = $2
           AND status = 'CONFIRMED'
           AND from_order < $4
           AND to_order > $3
         LIMIT 1`,
        [seatIds, travelDate, fromOrder, toOrder]
      );

      if (overlapRes.rows.length > 0) {
        const sameKeyRes = await client.query(
          `SELECT b.*, s.seat_number, bu.bus_number, bu.bus_name, bu.mode
           FROM bookings b
           JOIN seats s ON s.id = b.seat_id
           JOIN buses bu ON bu.id = b.bus_id
           WHERE b.idempotency_key = $1 OR b.idempotency_key LIKE $2`,
          [idemKeyStr, `${idemKeyStr}::%`]
        );
        await client.query('ROLLBACK');
        if (sameKeyRes.rows.length > 0) {
          const payload = { success: true, booking: sameKeyRes.rows[0], bookings: sameKeyRes.rows };
          await redis.set(redisIdemKey, JSON.stringify(payload), 'EX', 86400);
          return res.status(200).json({ ...payload, idempotentReplay: true });
        }
        return res.status(409).json({
          error: 'One or more seats were already booked for an overlapping segment.',
        });
      }

      const numLegs = toOrder - fromOrder;
      const convenienceFee =
        String(req.body.promoCode || '').toUpperCase() === 'TATKAL0'
          ? 0
          : Number(policies.convenience_fee || 0);
      const gstPercent = Number(policies.gst_percent || 0);
      const classMultipliers = {
        SL: 1,
        '3A': 1.8,
        '2A': 2.6,
        '1A': 4.0,
        CC: 1.4,
        ECONOMY: 1,
        FLEXI: 1.3,
        BUSINESS: 2.2,
      };
      const classMult = classMultipliers[String(req.body.coachClass || '').toUpperCase()] || 1;
      const quotaSurcharge = String(req.body.quota || '').toUpperCase() === 'TQ' ? 150 : 0;
      const insuranceFee = req.body.insuranceOpted ? 1 : 0;
      const promoDiscount =
        String(req.body.promoCode || '').toUpperCase() === 'FIRST50' ? 50 : 0;

      for (let i = 0; i < seatLockRes.rows.length; i += 1) {
        const seatRow = seatLockRes.rows[i];
        const perSeatBase = Math.round(numLegs * Number(seatRow.price_per_leg) * classMult) + quotaSurcharge;
        const perSeatGst = Math.round((perSeatBase * gstPercent) / 100);
        const perSeatTotal = Math.max(
          1,
          perSeatBase + (i === 0 ? convenienceFee - promoDiscount : 0) + perSeatGst + insuranceFee
        );
        const rowIdemKey = seatIds.length === 1 ? idemKeyStr : `${idemKeyStr}::${seatRow.id}`;
        const pnr = generatePnr();

        const insertRes = await client.query(
          `INSERT INTO bookings (
             pnr, bus_id, seat_id, user_id, travel_date, from_order, to_order,
             boarding_point, dropping_point, passenger_details, amount,
             payment_method, payment_id, payment_status, idempotency_key, status
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'PAID', $14, 'CONFIRMED')
           ON CONFLICT (idempotency_key) DO NOTHING
           RETURNING *`,
          [
            pnr,
            seatRow.bus_id,
            seatRow.id,
            userId,
            travelDate,
            fromOrder,
            toOrder,
            boardingPoint,
            droppingPoint,
            passengerDetails ? JSON.stringify(passengerDetails) : null,
            perSeatTotal,
            paymentMethod,
            paymentId,
            rowIdemKey,
          ]
        );

        if (insertRes.rows.length === 0) {
          isReplay = true;
          break;
        }
        committedBookings.push({
          ...insertRes.rows[0],
          seat_number: seatRow.seat_number,
          bus_number: seatRow.bus_number,
          bus_name: seatRow.bus_name,
          mode: seatRow.mode,
        });
      }

      if (isReplay) {
        await client.query('ROLLBACK');
        const replayRes = await db.query(
          `SELECT b.*, s.seat_number, bu.bus_number, bu.bus_name, bu.mode
           FROM bookings b
           JOIN seats s ON s.id = b.seat_id
           JOIN buses bu ON bu.id = b.bus_id
           WHERE b.idempotency_key = $1 OR b.idempotency_key LIKE $2`,
          [idemKeyStr, `${idemKeyStr}::%`]
        );
        committedBookings.push(...replayRes.rows);
      } else {
        await client.query('COMMIT');
      }
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    const responsePayload = {
      success: true,
      booking: committedBookings[0],
      bookings: committedBookings,
    };

    // Optional Gmail E-Ticket & Payment Slip dispatch
    if (!isReplay && req.body.contactEmail) {
      const stNames = await db
        .query(
          `SELECT stop_order, name FROM stations WHERE route_id = (SELECT route_id FROM buses WHERE id = $1)`,
          [committedBookings[0].bus_id]
        )
        .catch(() => ({ rows: [] }));
      const stMap = Object.fromEntries(stNames.rows.map((r) => [r.stop_order, r.name]));
      const emailResult = await sendTicketEmail({
        toEmail: req.body.contactEmail,
        bookings: committedBookings,
        fromStation: stMap[fromOrder] || req.body.fromStation,
        toStation: stMap[toOrder] || req.body.toStation,
      });
      responsePayload.emailStatus = emailResult;
    }

    await redis.set(redisIdemKey, JSON.stringify(responsePayload), 'EX', 86400);

    if (!isReplay) {
      if (allHoldKeys.length > 0) {
        await redis.del(...allHoldKeys);
      }

      const io = req.app.get('io');
      if (io) {
        for (const cb of committedBookings) {
          io.emit('seat_updated', {
            busId: cb.bus_id,
            seatId: cb.seat_id,
            seatNumber: cb.seat_number,
            travelDate,
            fromOrder,
            toOrder,
            status: 'BOOKED',
            userId,
          });
        }
      }
    }

    return res.status(200).json({ ...responsePayload, idempotentReplay: isReplay });
  } catch (err) {
    console.error('[Bookings:confirm] Error:', err);
    return res.status(500).json({ error: 'Booking confirmation failed' });
  }
}

async function getMyBookings(req, res) {
  try {
    const { rows } = await db.query(
      `SELECT
         b.*,
         s.seat_number,
         bu.bus_number,
         bu.bus_name,
         bu.bus_type,
         bu.mode,
         bu.is_tatkal,
         bu.departure_time,
         bu.arrival_time,
         r.name AS route_name,
         st_from.name AS from_station,
         st_to.name AS to_station
       FROM bookings b
       JOIN seats s ON s.id = b.seat_id
       JOIN buses bu ON bu.id = b.bus_id
       JOIN routes r ON r.id = bu.route_id
       LEFT JOIN stations st_from ON st_from.route_id = bu.route_id AND st_from.stop_order = b.from_order
       LEFT JOIN stations st_to ON st_to.route_id = bu.route_id AND st_to.stop_order = b.to_order
       WHERE b.user_id = $1
       ORDER BY b.created_at DESC
       LIMIT 100`,
      [String(req.user.id)]
    );
    return res.json({ bookings: rows });
  } catch (err) {
    console.error('[Bookings:my] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load your bookings' });
  }
}

async function getBookingByPnr(req, res) {
  const pnr = String(req.params.pnr || '').trim().toUpperCase();
  try {
    const { rows } = await db.query(
      `SELECT
         b.*,
         s.seat_number,
         bu.bus_number,
         bu.bus_name,
         bu.bus_type,
         bu.mode,
         bu.departure_time,
         bu.arrival_time,
         r.name AS route_name,
         st_from.name AS from_station,
         st_to.name AS to_station
       FROM bookings b
       JOIN seats s ON s.id = b.seat_id
       JOIN buses bu ON bu.id = b.bus_id
       JOIN routes r ON r.id = bu.route_id
       LEFT JOIN stations st_from ON st_from.route_id = bu.route_id AND st_from.stop_order = b.from_order
       LEFT JOIN stations st_to ON st_to.route_id = bu.route_id AND st_to.stop_order = b.to_order
       WHERE UPPER(b.pnr) = $1`,
      [pnr]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: `No ticket found for PNR ${pnr}` });
    }
    return res.json({ booking: rows[0] });
  } catch (err) {
    return res.status(500).json({ error: 'PNR lookup failed' });
  }
}

async function cancelBooking(req, res) {
  const bookingId = req.params.id;
  try {
    const existing = await db.query(
      `SELECT b.*, bu.is_tatkal
       FROM bookings b
       JOIN buses bu ON bu.id = b.bus_id
       WHERE b.id = $1`,
      [bookingId]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const booking = existing.rows[0];
    if (booking.user_id !== String(req.user.id) && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized to cancel this ticket' });
    }
    if (booking.status === 'CANCELLED') {
      return res.status(400).json({ error: 'Ticket is already cancelled' });
    }

    const refundAmount = booking.is_tatkal ? 0 : Math.round(Number(booking.amount) * 0.85);
    const { rows } = await db.query(
      `UPDATE bookings
       SET status = 'CANCELLED',
           refund_status = 'REFUNDED',
           refund_amount = $1
       WHERE id = $2
       RETURNING *`,
      [refundAmount, bookingId]
    );

    const io = req.app.get('io');
    if (io) {
      io.emit('seat_updated', {
        busId: booking.bus_id,
        seatId: booking.seat_id,
        travelDate: booking.travel_date,
        fromOrder: booking.from_order,
        toOrder: booking.to_order,
        status: 'AVAILABLE',
        reason: 'CANCELLED',
      });
      await notifyWaitlistIfAny(io, booking.bus_id, booking.travel_date);
    }

    return res.json({ success: true, booking: rows[0], refundAmount });
  } catch (err) {
    console.error('[Bookings:cancel] Error:', err.message);
    return res.status(500).json({ error: 'Failed to cancel booking' });
  }
}

async function getBookingLogs(req, res) {
  try {
    const logsRes = await db.query(`
      SELECT
        b.id,
        b.pnr,
        b.bus_id,
        bu.bus_number,
        bu.bus_name,
        bu.bus_type,
        bu.mode,
        r.name AS route_name,
        b.seat_id,
        s.seat_number,
        b.user_id,
        b.travel_date,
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
      if (row.status === 'CONFIRMED') {
        const key = `${row.bus_number}:${row.seat_number}`;
        seatCounts[key] = (seatCounts[key] || 0) + 1;
      }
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
        totalBookings: bookings.filter((b) => b.status === 'CONFIRMED').length,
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

    const patterns = ['hold:seat:*', 'idem:*', 'waitlist:*'];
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

async function emailTicket(req, res) {
  const bookingId = req.params.id;
  const toEmail = String(req.body.email || req.user.email || '').trim();
  if (!toEmail) {
    return res.status(400).json({ error: 'Recipient Gmail address is required.' });
  }

  try {
    const { rows } = await db.query(
      `SELECT b.*, s.seat_number, bu.bus_number, bu.bus_name,
              st_from.name AS from_station, st_to.name AS to_station
       FROM bookings b
       JOIN seats s ON s.id = b.seat_id
       JOIN buses bu ON bu.id = b.bus_id
       LEFT JOIN stations st_from ON st_from.route_id = bu.route_id AND st_from.stop_order = b.from_order
       LEFT JOIN stations st_to ON st_to.route_id = bu.route_id AND st_to.stop_order = b.to_order
       WHERE b.id = $1`,
      [bookingId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found.' });
    }
    const b = rows[0];
    if (b.user_id !== String(req.user.id) && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized to email this ticket.' });
    }

    const result = await sendTicketEmail({
      toEmail,
      bookings: [b],
      fromStation: b.from_station,
      toStation: b.to_station,
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    console.error('[Bookings:email] Error:', err.message);
    return res.status(500).json({ error: 'Failed to send ticket email.' });
  }
}

module.exports = {
  confirmBooking,
  getMyBookings,
  getBookingByPnr,
  cancelBooking,
  emailTicket,
  getBookingLogs,
  resetDemo,
};
