const db = require('../config/db');
const { redis, HOLD_LEGS_LUA, RELEASE_LEGS_LUA, getHoldKeys } = require('../config/redis');

async function getPoliciesMap() {
  const defaults = {
    hold_ttl_seconds: Number(process.env.SEAT_HOLD_TTL_SECONDS || 300),
    convenience_fee: 25,
    gst_percent: 5,
    cancellation_policy:
      'Free cancellation up to 6 hours before departure. Tatkal bookings are non-refundable.',
    tatkal_policy:
      'Tatkal Express buses use atomic Redis Lua locks with zero grace extensions.',
  };

  try {
    const { rows } = await db.query('SELECT key, value FROM policies');
    for (const row of rows) {
      if (row.key === 'hold_ttl_seconds' || row.key === 'convenience_fee' || row.key === 'gst_percent') {
        const num = Number(row.value);
        if (!Number.isNaN(num)) defaults[row.key] = num;
      } else {
        defaults[row.key] = row.value;
      }
    }
  } catch {
    // fallback to defaults
  }
  return defaults;
}

async function getStations(req, res) {
  try {
    const routeId = req.query.routeId ? Number(req.query.routeId) : null;
    const [routesRes, stationsRes, policies] = await Promise.all([
      db.query('SELECT id, name, code FROM routes ORDER BY id ASC'),
      routeId
        ? db.query(
            'SELECT id, route_id, name, stop_order, pickup_point, dropping_point FROM stations WHERE route_id = $1 ORDER BY stop_order ASC',
            [routeId]
          )
        : db.query(
            'SELECT id, route_id, name, stop_order, pickup_point, dropping_point FROM stations ORDER BY route_id ASC, stop_order ASC'
          ),
      getPoliciesMap(),
    ]);

    const uniqueStationNames = [...new Set(stationsRes.rows.map((s) => s.name))];

    return res.json({
      routes: routesRes.rows,
      stations: stationsRes.rows,
      uniqueStationNames,
      policies,
    });
  } catch (err) {
    console.error('[Seats:getStations] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load routes and stations' });
  }
}

async function searchBuses(req, res) {
  const fromName = req.query.fromName ? String(req.query.fromName).trim() : null;
  const toName = req.query.toName ? String(req.query.toName).trim() : null;
  const routeIdParam = req.query.routeId ? Number(req.query.routeId) : null;

  try {
    let matchedSegments = [];

    if (fromName && toName) {
      const segRes = await db.query(
        `SELECT
           r.id AS route_id,
           r.name AS route_name,
           r.code AS route_code,
           s1.stop_order AS from_order,
           s2.stop_order AS to_order,
           s1.name AS from_station,
           s2.name AS to_station,
           s1.pickup_point,
           s2.dropping_point
         FROM stations s1
         JOIN stations s2 ON s1.route_id = s2.route_id
         JOIN routes r ON r.id = s1.route_id
         WHERE LOWER(s1.name) = LOWER($1)
           AND LOWER(s2.name) = LOWER($2)
           AND s1.stop_order < s2.stop_order`,
        [fromName, toName]
      );
      matchedSegments = segRes.rows;
    } else if (routeIdParam) {
      const fromOrder = Number(req.query.from || 1);
      const toOrder = Number(req.query.to || 4);
      const segRes = await db.query(
        `SELECT
           r.id AS route_id,
           r.name AS route_name,
           r.code AS route_code,
           s1.stop_order AS from_order,
           s2.stop_order AS to_order,
           s1.name AS from_station,
           s2.name AS to_station,
           s1.pickup_point,
           s2.dropping_point
         FROM stations s1
         JOIN stations s2 ON s1.route_id = s2.route_id
         JOIN routes r ON r.id = s1.route_id
         WHERE r.id = $1 AND s1.stop_order = $2 AND s2.stop_order = $3`,
        [routeIdParam, fromOrder, toOrder]
      );
      matchedSegments = segRes.rows;
    }

    if (matchedSegments.length === 0) {
      return res.json({ buses: [], policies: await getPoliciesMap() });
    }

    const policies = await getPoliciesMap();
    const busesList = [];

    for (const seg of matchedSegments) {
      const busesRes = await db.query(
        `SELECT * FROM buses WHERE route_id = $1 AND is_active = true ORDER BY is_tatkal DESC, departure_time ASC`,
        [seg.route_id]
      );

      for (const bus of busesRes.rows) {
        const [seatsRes, bookedRes] = await Promise.all([
          db.query('SELECT id FROM seats WHERE bus_id = $1', [bus.id]),
          db.query(
            `SELECT DISTINCT seat_id FROM bookings
             WHERE bus_id = $1 AND status = 'CONFIRMED'
               AND from_order < $3 AND to_order > $2`,
            [bus.id, seg.from_order, seg.to_order]
          ),
        ]);

        const bookedIds = new Set(bookedRes.rows.map((r) => r.seat_id));
        const allKeys = [];
        const seatIds = seatsRes.rows.map((r) => r.id);
        for (const sid of seatIds) {
          if (!bookedIds.has(sid)) {
            allKeys.push(...getHoldKeys(sid, seg.from_order, seg.to_order));
          }
        }

        const numLegs = seg.to_order - seg.from_order;
        const holdVals = allKeys.length > 0 ? await redis.mget(allKeys) : [];
        let heldCount = 0;
        let idx = 0;
        for (const sid of seatIds) {
          if (!bookedIds.has(sid)) {
            const slice = holdVals.slice(idx * numLegs, (idx + 1) * numLegs);
            if (slice.some((v) => v !== null)) {
              heldCount += 1;
            }
            idx += 1;
          }
        }

        const availableSeats = Math.max(0, seatIds.length - bookedIds.size - heldCount);
        const baseFare = Number(bus.price_per_leg) * numLegs;

        busesList.push({
          ...bus,
          price_per_leg: Number(bus.price_per_leg),
          route_name: seg.route_name,
          route_code: seg.route_code,
          from_order: seg.from_order,
          to_order: seg.to_order,
          from_station: seg.from_station,
          to_station: seg.to_station,
          pickup_point: seg.pickup_point,
          dropping_point: seg.dropping_point,
          available_seats: availableSeats,
          held_seats: heldCount,
          booked_seats: bookedIds.size,
          segment_fare: baseFare,
        });
      }
    }

    return res.json({ buses: busesList, policies });
  } catch (err) {
    console.error('[Seats:searchBuses] Error:', err.message);
    return res.status(500).json({ error: 'Failed to search buses' });
  }
}

async function getSeats(req, res) {
  const busId = req.query.busId ? Number(req.query.busId) : 1;
  const fromOrder = Number(req.query.from || 1);
  const toOrder = Number(req.query.to || 4);

  if (!Number.isInteger(busId) || !Number.isInteger(fromOrder) || !Number.isInteger(toOrder) || fromOrder < 1 || fromOrder >= toOrder) {
    return res.status(400).json({ error: 'Invalid busId or route segment: from must be less than to.' });
  }

  try {
    const [busRes, seatsResult, bookingsResult, policies] = await Promise.all([
      db.query(
        `SELECT b.*, r.name AS route_name
         FROM buses b
         JOIN routes r ON r.id = b.route_id
         WHERE b.id = $1`,
        [busId]
      ),
      db.query('SELECT id, seat_number FROM seats WHERE bus_id = $1 ORDER BY id ASC', [busId]),
      db.query(
        `SELECT seat_id, user_id, from_order, to_order
         FROM bookings
         WHERE bus_id = $1
           AND status = 'CONFIRMED'
           AND from_order < $3
           AND to_order > $2`,
        [busId, fromOrder, toOrder]
      ),
      getPoliciesMap(),
    ]);

    if (busRes.rows.length === 0) {
      return res.status(404).json({ error: 'Bus not found.' });
    }

    const bus = busRes.rows[0];
    const seats = seatsResult.rows;
    const bookedMap = new Map();
    for (const b of bookingsResult.rows) {
      if (!bookedMap.has(b.seat_id)) {
        bookedMap.set(b.seat_id, b);
      }
    }

    const numLegs = toOrder - fromOrder;
    const allHoldKeys = [];
    for (const seat of seats) {
      allHoldKeys.push(...getHoldKeys(seat.id, fromOrder, toOrder));
    }

    const holdValues = allHoldKeys.length > 0 ? await redis.mget(allHoldKeys) : [];
    const heldSeatIndices = [];
    const ttlPipeline = redis.pipeline();
    seats.forEach((seat, idx) => {
      const offset = idx * numLegs;
      const slice = holdValues.slice(offset, offset + numLegs);
      const holder = slice.find((v) => v !== null);
      if (holder) {
        heldSeatIndices.push({ idx, holder });
        ttlPipeline.ttl(allHoldKeys[offset + slice.indexOf(holder)]);
      }
    });

    const ttlResults = heldSeatIndices.length > 0 ? await ttlPipeline.exec() : [];
    const ttlMap = new Map();
    heldSeatIndices.forEach((item, i) => {
      const ttl = ttlResults[i] && ttlResults[i][1] > 0 ? ttlResults[i][1] : policies.hold_ttl_seconds;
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

    const pricePerLeg = Number(bus.price_per_leg);
    const baseFare = numLegs * pricePerLeg;
    const convenienceFee = Number(policies.convenience_fee || 0);
    const gstAmount = Math.round((baseFare * Number(policies.gst_percent || 0)) / 100);
    const grandTotal = baseFare + convenienceFee + gstAmount;

    return res.json({
      bus: { ...bus, price_per_leg: pricePerLeg },
      fromOrder,
      toOrder,
      pricePerLeg,
      totalAmount: baseFare,
      convenienceFee,
      gstAmount,
      grandTotal,
      policies,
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
    const [seatRes, overlapRes, policies] = await Promise.all([
      db.query(
        `SELECT s.id, s.seat_number, s.bus_id, b.price_per_leg, b.bus_number, b.bus_name
         FROM seats s
         JOIN buses b ON b.id = s.bus_id
         WHERE s.id = $1`,
        [seatId]
      ),
      db.query(
        `SELECT id FROM bookings
         WHERE seat_id = $1
           AND status = 'CONFIRMED'
           AND from_order < $3
           AND to_order > $2
         LIMIT 1`,
        [seatId, fromOrder, toOrder]
      ),
      getPoliciesMap(),
    ]);

    if (seatRes.rows.length === 0) {
      return res.status(404).json({ error: 'Seat not found.' });
    }
    if (overlapRes.rows.length > 0) {
      return res.status(409).json({ error: 'Seat is already booked for an overlapping segment.' });
    }

    const seatRow = seatRes.rows[0];
    const holdTtl = Number(policies.hold_ttl_seconds || 300);
    const keys = getHoldKeys(seatId, fromOrder, toOrder);
    const acquired = await redis.eval(HOLD_LEGS_LUA, keys.length, ...keys, userId, holdTtl);

    if (acquired !== 1) {
      return res.status(409).json({ error: 'Seat is currently held by another user for an overlapping leg.' });
    }

    const numLegs = toOrder - fromOrder;
    const baseFare = numLegs * Number(seatRow.price_per_leg);
    const convenienceFee = Number(policies.convenience_fee || 0);
    const gstAmount = Math.round((baseFare * Number(policies.gst_percent || 0)) / 100);
    const grandTotal = baseFare + convenienceFee + gstAmount;

    const expiresAt = Date.now() + holdTtl * 1000;
    const io = req.app.get('io');
    if (io) {
      io.emit('seat_updated', {
        busId: seatRow.bus_id,
        seatId,
        seatNumber: seatRow.seat_number,
        fromOrder,
        toOrder,
        status: 'HELD',
        userId,
        expiresAt,
      });
    }

    return res.json({
      success: true,
      busId: seatRow.bus_id,
      busNumber: seatRow.bus_number,
      busName: seatRow.bus_name,
      seatId,
      seatNumber: seatRow.seat_number,
      fromOrder,
      toOrder,
      userId,
      ttlSeconds: holdTtl,
      expiresAt,
      baseFare,
      convenienceFee,
      gstAmount,
      amount: grandTotal,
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

    const seatInfo = await db.query('SELECT bus_id FROM seats WHERE id = $1', [seatId]);
    const io = req.app.get('io');
    if (io) {
      io.emit('seat_updated', {
        busId: seatInfo.rows[0]?.bus_id,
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
  getPoliciesMap,
  getStations,
  searchBuses,
  getSeats,
  holdSeat,
  releaseHold,
};
