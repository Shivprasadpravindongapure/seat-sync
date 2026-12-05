const db = require('../config/db');
const { redis, HOLD_LEGS_LUA, RELEASE_LEGS_LUA, getHoldKeys } = require('../config/redis');

const HOLD_TTL = Number(process.env.SEAT_HOLD_TTL_SECONDS || 300);
const PRICE_PER_LEG = Number(process.env.PRICE_PER_LEG || 250);

async function getStations(req, res) {
  try {
    const { rows } = await db.query(
      'SELECT id, name, stop_order FROM stations ORDER BY stop_order ASC'
    );
    return res.json({ stations: rows });
  } catch (err) {
    console.error('[Seats:getStations] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load stations' });
  }
}

async function getSeats(req, res) {
  const fromOrder = Number(req.query.from || 1);
  const toOrder = Number(req.query.to || 4);

  if (!Number.isInteger(fromOrder) || !Number.isInteger(toOrder) || fromOrder < 1 || fromOrder >= toOrder) {
    return res.status(400).json({ error: 'Invalid route segment: from must be less than to.' });
  }

  try {
    const [seatsResult, bookingsResult] = await Promise.all([
      db.query('SELECT id, seat_number FROM seats ORDER BY id ASC'),
      db.query(
        `SELECT seat_id, user_id, from_order, to_order
         FROM bookings
         WHERE status = 'CONFIRMED'
           AND from_order < $2
           AND to_order > $1`,
        [fromOrder, toOrder]
      ),
    ]);

    const seats = seatsResult.rows;
    const bookedMap = new Map();
    for (const b of bookingsResult.rows) {
      if (!bookedMap.has(b.seat_id)) {
        bookedMap.set(b.seat_id, b);
      }
    }

    // Batch-fetch all Redis hold keys for all seats across requested legs
    const numLegs = toOrder - fromOrder;
    const allHoldKeys = [];
    for (const seat of seats) {
      allHoldKeys.push(...getHoldKeys(seat.id, fromOrder, toOrder));
    }

    const holdValues = allHoldKeys.length > 0 ? await redis.mget(allHoldKeys) : [];

    // Also fetch TTLs for any held seats in one pipeline
    const heldSeatIndices = [];
    const ttlPipeline = redis.pipeline();
    seats.forEach((seat, idx) => {
      const offset = idx * numLegs;
      const slice = holdValues.slice(offset, offset + numLegs);
      const holder = slice.find((v) => v !== null);
      if (holder) {
        heldSeatIndices.push({ idx, holder, firstKey: allHoldKeys[offset + slice.indexOf(holder)] });
        ttlPipeline.ttl(allHoldKeys[offset + slice.indexOf(holder)]);
      }
    });

    const ttlResults = heldSeatIndices.length > 0 ? await ttlPipeline.exec() : [];
    const ttlMap = new Map();
    heldSeatIndices.forEach((item, i) => {
      const ttl = ttlResults[i] && ttlResults[i][1] > 0 ? ttlResults[i][1] : HOLD_TTL;
      ttlMap.set(item.idx, { holder: item.holder, ttlSeconds: ttl });
    });

    const currentUserId = req.user ? req.user.id : null;

    const enrichedSeats = seats.map((seat, idx) => {
      const booking = bookedMap.get(seat.id);
      if (booking) {
        return {
          id: seat.id,
          seatNumber: seat.seat_number,
          status: 'BOOKED',
          bookedBy: booking.user_id,
          isMine: currentUserId ? booking.user_id === currentUserId : false,
        };
      }

      const holdInfo = ttlMap.get(idx);
      if (holdInfo) {
        return {
          id: seat.id,
          seatNumber: seat.seat_number,
          status: 'HELD',
          heldBy: holdInfo.holder,
          ttlSeconds: holdInfo.ttlSeconds,
          isMine: currentUserId ? holdInfo.holder === currentUserId : false,
        };
      }

      return {
        id: seat.id,
        seatNumber: seat.seat_number,
        status: 'AVAILABLE',
        isMine: false,
      };
    });

    return res.json({
      fromOrder,
      toOrder,
      pricePerLeg: PRICE_PER_LEG,
      totalAmount: (toOrder - fromOrder) * PRICE_PER_LEG,
      seats: enrichedSeats,
    });
  } catch (err) {
    console.error('[Seats:getSeats] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load seats' });
  }
}

async function holdSeat(req, res) {
  const seatId = Number(req.body.seatId);
  const fromOrder = Number(req.body.fromOrder);
  const toOrder = Number(req.body.toOrder);
  const virtualUserId = req.body.virtualUserId ? String(req.body.virtualUserId).slice(0, 60) : null;
  const userId = virtualUserId ? `${req.user.id}:${virtualUserId}` : String(req.user.id);

  if (
    !Number.isInteger(seatId) ||
    !Number.isInteger(fromOrder) ||
    !Number.isInteger(toOrder) ||
    fromOrder < 1 ||
    fromOrder >= toOrder
  ) {
    return res.status(400).json({ error: 'Valid seatId, fromOrder, and toOrder (from < to) are required.' });
  }

  try {
    // Verify seat exists & no confirmed booking overlaps
    const [seatRes, overlapRes] = await Promise.all([
      db.query('SELECT id, seat_number FROM seats WHERE id = $1', [seatId]),
      db.query(
        `SELECT id FROM bookings
         WHERE seat_id = $1
           AND status = 'CONFIRMED'
           AND from_order < $3
           AND to_order > $2
         LIMIT 1`,
        [seatId, fromOrder, toOrder]
      ),
    ]);

    if (seatRes.rows.length === 0) {
      return res.status(404).json({ error: 'Seat not found.' });
    }
    if (overlapRes.rows.length > 0) {
      return res.status(409).json({ error: 'Seat is already booked for an overlapping segment.' });
    }

    const keys = getHoldKeys(seatId, fromOrder, toOrder);
    const acquired = await redis.eval(HOLD_LEGS_LUA, keys.length, ...keys, userId, HOLD_TTL);

    if (acquired !== 1) {
      return res.status(409).json({ error: 'Seat is currently held by another user for an overlapping leg.' });
    }

    const expiresAt = Date.now() + HOLD_TTL * 1000;
    const io = req.app.get('io');
    if (io) {
      io.emit('seat_updated', {
        seatId,
        seatNumber: seatRes.rows[0].seat_number,
        fromOrder,
        toOrder,
        status: 'HELD',
        userId,
        expiresAt,
      });
    }

    return res.json({
      success: true,
      seatId,
      seatNumber: seatRes.rows[0].seat_number,
      fromOrder,
      toOrder,
      userId,
      ttlSeconds: HOLD_TTL,
      expiresAt,
      amount: (toOrder - fromOrder) * PRICE_PER_LEG,
    });
  } catch (err) {
    console.error('[Seats:holdSeat] Error:', err.message);
    return res.status(500).json({ error: 'Failed to hold seat' });
  }
}

async function releaseHold(req, res) {
  const seatId = Number(req.body.seatId || req.query.seatId);
  const fromOrder = Number(req.body.fromOrder || req.query.fromOrder);
  const toOrder = Number(req.body.toOrder || req.query.toOrder);
  const userId = String(req.user.id);

  if (!Number.isInteger(seatId) || !Number.isInteger(fromOrder) || !Number.isInteger(toOrder) || fromOrder >= toOrder) {
    return res.status(400).json({ error: 'Valid seatId, fromOrder, and toOrder are required.' });
  }

  try {
    const keys = getHoldKeys(seatId, fromOrder, toOrder);
    const released = await redis.eval(RELEASE_LEGS_LUA, keys.length, ...keys, userId);

    if (released !== 1) {
      return res.status(403).json({ error: 'You do not own the active hold for this seat.' });
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('seat_updated', {
        seatId,
        fromOrder,
        toOrder,
        status: 'AVAILABLE',
        userId,
      });
    }

    return res.json({ success: true, seatId, fromOrder, toOrder, status: 'AVAILABLE' });
  } catch (err) {
    console.error('[Seats:releaseHold] Error:', err.message);
    return res.status(500).json({ error: 'Failed to release hold' });
  }
}

module.exports = {
  getStations,
  getSeats,
  holdSeat,
  releaseHold,
};
