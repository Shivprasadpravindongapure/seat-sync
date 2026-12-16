const db = require('../config/db');
const {
  redis,
  HOLD_LEGS_LUA,
  RELEASE_LEGS_LUA,
  normalizeDate,
  getHoldKeys,
  getWaitlistKey,
} = require('../config/redis');

async function getPoliciesMap() {
  const defaults = {
    hold_ttl_seconds: Number(process.env.SEAT_HOLD_TTL_SECONDS || 300),
    convenience_fee: 25,
    gst_percent: 5,
    cancellation_policy:
      'Free cancellation up to 6 hours before departure (85% instant refund). Tatkal bookings receive 0% refund.',
    tatkal_policy:
      'Tatkal bookings use atomic Redis Lua locks + Redis Sorted Set Waitlist for fair flash-sale allocation.',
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

async function notifyWaitlistIfAny(io, busId, travelDate) {
  try {
    const wlKey = getWaitlistKey(busId, travelDate);
    const nextUsers = await redis.zrange(wlKey, 0, 0);
    if (nextUsers.length > 0 && io) {
      io.emit('waitlist_alert', {
        busId: Number(busId),
        travelDate: normalizeDate(travelDate),
        userId: nextUsers[0],
        message: 'A seat just opened up! Book now before another passenger grabs it.',
      });
    }
  } catch {
    // ignore waitlist alert error
  }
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
  const modeFilter = req.query.mode ? String(req.query.mode).toUpperCase() : 'ALL';
  const travelDate = normalizeDate(req.query.date);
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
      return res.json({ buses: [], travelDate, policies: await getPoliciesMap() });
    }

    const policies = await getPoliciesMap();
    const busesList = [];

    for (const seg of matchedSegments) {
      const modeClause = modeFilter !== 'ALL' ? 'AND mode = $2' : '';
      const params = modeFilter !== 'ALL' ? [seg.route_id, modeFilter] : [seg.route_id];
      const busesRes = await db.query(
        `SELECT * FROM buses WHERE route_id = $1 ${modeClause} AND is_active = true ORDER BY is_tatkal DESC, departure_time ASC`,
        params
      );

      for (const bus of busesRes.rows) {
        const [seatsRes, bookedRes, waitlistCount] = await Promise.all([
          db.query('SELECT id FROM seats WHERE bus_id = $1', [bus.id]),
          db.query(
            `SELECT DISTINCT seat_id FROM bookings
             WHERE bus_id = $1 AND travel_date = $2 AND status = 'CONFIRMED'
               AND from_order < $4 AND to_order > $3`,
            [bus.id, travelDate, seg.from_order, seg.to_order]
          ),
          redis.zcard(getWaitlistKey(bus.id, travelDate)),
        ]);

        const bookedIds = new Set(bookedRes.rows.map((r) => r.seat_id));
        const allKeys = [];
        const seatIds = seatsRes.rows.map((r) => r.id);
        for (const sid of seatIds) {
          if (!bookedIds.has(sid)) {
            allKeys.push(...getHoldKeys(sid, seg.from_order, seg.to_order, travelDate));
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
          travel_date: travelDate,
          from_order: seg.from_order,
          to_order: seg.to_order,
          from_station: seg.from_station,
          to_station: seg.to_station,
          pickup_point: seg.pickup_point,
          dropping_point: seg.dropping_point,
          available_seats: availableSeats,
          held_seats: heldCount,
          booked_seats: bookedIds.size,
          waitlist_count: Number(waitlistCount || 0),
          segment_fare: baseFare,
        });
      }
    }

    return res.json({ buses: busesList, travelDate, policies });
  } catch (err) {
    console.error('[Seats:searchBuses] Error:', err.message);
    return res.status(500).json({ error: 'Failed to search vehicles' });
  }
}

async function computeSplitRecommendation(busId, travelDate, fromOrder, toOrder, seats, allBookings) {
  if (toOrder - fromOrder < 2) return null;

  const legPlans = [];
  for (let leg = fromOrder; leg < toOrder; leg += 1) {
    let foundSeat = null;
    for (const seat of seats) {
      const hasBooking = allBookings.some(
        (b) => b.seat_id === seat.id && b.from_order < leg + 1 && b.to_order > leg
      );
      if (hasBooking) continue;
      const holdVal = await redis.get(getHoldKeys(seat.id, leg, leg + 1, travelDate)[0]);
      if (!holdVal) {
        foundSeat = seat;
        break;
      }
    }
    if (!foundSeat) return null;
    legPlans.push({
      fromOrder: leg,
      toOrder: leg + 1,
      seatId: foundSeat.id,
      seatNumber: foundSeat.seat_number,
    });
  }

  return {
    message: 'No single seat is free for the entire trip, but you can complete it with a same-vehicle seat switch:',
    legs: legPlans,
  };
}

async function getSeats(req, res) {
  const busId = req.query.busId ? Number(req.query.busId) : 1;
  const fromOrder = Number(req.query.from || 1);
  const toOrder = Number(req.query.to || 4);
  const travelDate = normalizeDate(req.query.date);

  if (!Number.isInteger(busId) || !Number.isInteger(fromOrder) || !Number.isInteger(toOrder) || fromOrder < 1 || fromOrder >= toOrder) {
    return res.status(400).json({ error: 'Invalid busId or route segment: from must be less than to.' });
  }

  try {
    const [busRes, seatsResult, bookingsResult, policies, waitlistCount] = await Promise.all([
      db.query(
        `SELECT b.*, r.name AS route_name
         FROM buses b
         JOIN routes r ON r.id = b.route_id
         WHERE b.id = $1`,
        [busId]
      ),
      db.query('SELECT id, seat_number, deck, berth_type FROM seats WHERE bus_id = $1 ORDER BY id ASC', [busId]),
      db.query(
        `SELECT seat_id, user_id, from_order, to_order
         FROM bookings
         WHERE bus_id = $1
           AND travel_date = $2
           AND status = 'CONFIRMED'
           AND from_order < $4
           AND to_order > $3`,
        [busId, travelDate, fromOrder, toOrder]
      ),
      getPoliciesMap(),
      redis.zcard(getWaitlistKey(busId, travelDate)),
    ]);

    if (busRes.rows.length === 0) {
      return res.status(404).json({ error: 'Vehicle not found.' });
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
      allHoldKeys.push(...getHoldKeys(seat.id, fromOrder, toOrder, travelDate));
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
    let availableCount = 0;

    const enrichedSeats = seats.map((seat, idx) => {
      const booking = bookedMap.get(seat.id);
      if (booking) {
        return {
          id: seat.id,
          seatNumber: seat.seat_number,
          deck: seat.deck,
          berthType: seat.berth_type,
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
          deck: seat.deck,
          berthType: seat.berth_type,
          status: 'HELD',
          heldBy: holdInfo.holder,
          ttlSeconds: holdInfo.ttlSeconds,
          isMine: currentUserId ? holdInfo.holder === currentUserId : false,
        };
      }

      availableCount += 1;
      return {
        id: seat.id,
        seatNumber: seat.seat_number,
        deck: seat.deck,
        berthType: seat.berth_type,
        status: 'AVAILABLE',
        isMine: false,
      };
    });

    const splitRecommendation =
      availableCount === 0
        ? await computeSplitRecommendation(busId, travelDate, fromOrder, toOrder, seats, bookingsResult.rows)
        : null;

    const pricePerLeg = Number(bus.price_per_leg);
    const baseFare = numLegs * pricePerLeg;
    const convenienceFee = Number(policies.convenience_fee || 0);
    const gstAmount = Math.round((baseFare * Number(policies.gst_percent || 0)) / 100);
    const grandTotal = baseFare + convenienceFee + gstAmount;

    return res.json({
      bus: { ...bus, price_per_leg: pricePerLeg },
      travelDate,
      fromOrder,
      toOrder,
      pricePerLeg,
      totalAmount: baseFare,
      convenienceFee,
      gstAmount,
      grandTotal,
      waitlistCount: Number(waitlistCount || 0),
      splitRecommendation,
      policies,
      seats: enrichedSeats,
    });
  } catch (err) {
    console.error('[Seats:getSeats] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load seats' });
  }
}

async function holdSeat(req, res) {
  const rawSeatIds = Array.isArray(req.body.seatIds)
    ? req.body.seatIds.map(Number)
    : req.body.seatId
    ? [Number(req.body.seatId)]
    : [];
  const seatIds = [...new Set(rawSeatIds)].filter((id) => Number.isInteger(id) && id > 0);

  const fromOrder = Number(req.body.fromOrder);
  const toOrder = Number(req.body.toOrder);
  const travelDate = normalizeDate(req.body.travelDate);
  const virtualUserId = req.body.virtualUserId ? String(req.body.virtualUserId).slice(0, 60) : null;
  const userId = virtualUserId ? `${req.user.id}:${virtualUserId}` : String(req.user.id);

  if (
    seatIds.length === 0 ||
    seatIds.length > 6 ||
    !Number.isInteger(fromOrder) ||
    !Number.isInteger(toOrder) ||
    fromOrder < 1 ||
    fromOrder >= toOrder
  ) {
    return res.status(400).json({ error: 'Valid seatId(s) (max 6), fromOrder, and toOrder are required.' });
  }

  try {
    // Layer 1 (Fast Path): Acquire atomic Redis Lua lock FIRST so 99% of losing race requests
    // are rejected in-memory without hammering PostgreSQL connection pool
    const holdTtl = 300;
    const allKeys = [];
    for (const sid of seatIds) {
      allKeys.push(...getHoldKeys(sid, fromOrder, toOrder, travelDate));
    }

    const acquired = await redis.eval(HOLD_LEGS_LUA, allKeys.length, ...allKeys, userId, holdTtl);
    if (acquired !== 1) {
      return res.status(409).json({ error: 'Seat is currently held by another user for an overlapping leg.' });
    }

    // Layer 2: Verify seat metadata & confirmed PostgreSQL bookings (only winners reach here)
    const [seatsRes, overlapRes, policies] = await Promise.all([
      db.query(
        `SELECT s.id, s.seat_number, s.bus_id, b.price_per_leg, b.bus_number, b.bus_name, b.mode
         FROM seats s
         JOIN buses b ON b.id = s.bus_id
         WHERE s.id = ANY($1::int[])`,
        [seatIds]
      ),
      db.query(
        `SELECT seat_id FROM bookings
         WHERE seat_id = ANY($1::int[])
           AND travel_date = $2
           AND status = 'CONFIRMED'
           AND from_order < $4
           AND to_order > $3
         LIMIT 1`,
        [seatIds, travelDate, fromOrder, toOrder]
      ),
      getPoliciesMap(),
    ]);

    if (seatsRes.rows.length !== seatIds.length) {
      await redis.del(...allKeys).catch(() => {});
      return res.status(404).json({ error: 'One or more seats not found.' });
    }
    if (overlapRes.rows.length > 0) {
      await redis.del(...allKeys).catch(() => {});
      return res.status(409).json({ error: 'One or more selected seats are already booked for an overlapping leg.' });
    }

    const policyTtl = Number(policies.hold_ttl_seconds || 300);
    if (policyTtl !== holdTtl) {
      await Promise.all(allKeys.map((k) => redis.expire(k, policyTtl)));
    }

    const firstSeat = seatsRes.rows[0];
    const numLegs = toOrder - fromOrder;
    const baseFare = numLegs * Number(firstSeat.price_per_leg) * seatIds.length;
    const convenienceFee = Number(policies.convenience_fee || 0);
    const gstAmount = Math.round((baseFare * Number(policies.gst_percent || 0)) / 100);
    const grandTotal = baseFare + convenienceFee + gstAmount;

    const expiresAt = Date.now() + policyTtl * 1000;
    const io = req.app.get('io');
    if (io) {
      for (const s of seatsRes.rows) {
        io.emit('seat_updated', {
          busId: s.bus_id,
          seatId: s.id,
          seatNumber: s.seat_number,
          travelDate,
          fromOrder,
          toOrder,
          status: 'HELD',
          userId,
          expiresAt,
        });
      }
    }

    return res.json({
      success: true,
      busId: firstSeat.bus_id,
      busNumber: firstSeat.bus_number,
      busName: firstSeat.bus_name,
      mode: firstSeat.mode,
      travelDate,
      seatId: firstSeat.id,
      seatIds,
      seatNumber: seatsRes.rows.map((s) => s.seat_number).join(', '),
      seats: seatsRes.rows.map((s) => ({ id: s.id, seatNumber: s.seat_number })),
      fromOrder,
      toOrder,
      userId,
      ttlSeconds: policyTtl,
      expiresAt,
      baseFare,
      convenienceFee,
      gstAmount,
      amount: grandTotal,
    });
  } catch (err) {
    console.error('[Seats:holdSeat] Error:', err.message);
    return res.status(500).json({ error: 'Failed to hold seat(s)' });
  }
}

async function releaseHold(req, res) {
  const rawSeatIds = Array.isArray(req.body.seatIds)
    ? req.body.seatIds.map(Number)
    : req.body.seatId || req.query.seatId
    ? [Number(req.body.seatId || req.query.seatId)]
    : [];
  const seatIds = [...new Set(rawSeatIds)].filter((id) => Number.isInteger(id) && id > 0);
  const fromOrder = Number(req.body.fromOrder || req.query.fromOrder);
  const toOrder = Number(req.body.toOrder || req.query.toOrder);
  const travelDate = normalizeDate(req.body.travelDate || req.query.travelDate);
  const userId = String(req.user.id);

  if (seatIds.length === 0 || !Number.isInteger(fromOrder) || !Number.isInteger(toOrder) || fromOrder >= toOrder) {
    return res.status(400).json({ error: 'Valid seatId(s), fromOrder, and toOrder are required.' });
  }

  try {
    const allKeys = [];
    for (const sid of seatIds) {
      allKeys.push(...getHoldKeys(sid, fromOrder, toOrder, travelDate));
    }

    const released = await redis.eval(RELEASE_LEGS_LUA, allKeys.length, ...allKeys, userId);
    if (released !== 1) {
      return res.status(403).json({ error: 'You do not own the active hold for this seat.' });
    }

    const seatInfo = await db.query('SELECT id, bus_id FROM seats WHERE id = ANY($1::int[])', [seatIds]);
    const io = req.app.get('io');
    if (io) {
      for (const s of seatInfo.rows) {
        io.emit('seat_updated', {
          busId: s.bus_id,
          seatId: s.id,
          travelDate,
          fromOrder,
          toOrder,
          status: 'AVAILABLE',
          userId,
        });
      }
      if (seatInfo.rows[0]) {
        await notifyWaitlistIfAny(io, seatInfo.rows[0].bus_id, travelDate);
      }
    }

    return res.json({ success: true, seatIds, fromOrder, toOrder, status: 'AVAILABLE' });
  } catch (err) {
    console.error('[Seats:releaseHold] Error:', err.message);
    return res.status(500).json({ error: 'Failed to release hold' });
  }
}

async function joinWaitlist(req, res) {
  const busId = Number(req.body.busId);
  const travelDate = normalizeDate(req.body.travelDate);
  const userId = String(req.user.id);

  if (!busId) {
    return res.status(400).json({ error: 'busId is required.' });
  }

  try {
    const wlKey = getWaitlistKey(busId, travelDate);
    await redis.zadd(wlKey, Date.now(), userId);
    await redis.expire(wlKey, 86400);
    const rank = await redis.zrank(wlKey, userId);
    const total = await redis.zcard(wlKey);

    return res.json({
      success: true,
      busId,
      travelDate,
      position: rank !== null ? rank + 1 : total,
      totalWaitlisted: total,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to join waitlist' });
  }
}

module.exports = {
  getPoliciesMap,
  notifyWaitlistIfAny,
  getStations,
  searchBuses,
  getSeats,
  holdSeat,
  releaseHold,
  joinWaitlist,
};
