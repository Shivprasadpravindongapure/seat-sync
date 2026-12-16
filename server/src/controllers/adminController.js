const db = require('../config/db');
const { generateSeatsForVehicle } = require('../utils/seatGenerator');

async function getAdminOverview(req, res) {
  try {
    const [routesRes, stationsRes, busesRes, policiesRes, statsRes, bookingsRes] = await Promise.all([
      db.query('SELECT * FROM routes ORDER BY id ASC'),
      db.query('SELECT * FROM stations ORDER BY route_id ASC, stop_order ASC'),
      db.query(
        `SELECT b.*, r.name AS route_name, r.code AS route_code
         FROM buses b
         JOIN routes r ON r.id = b.route_id
         ORDER BY b.id DESC`
      ),
      db.query('SELECT * FROM policies ORDER BY id ASC'),
      db.query(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'CONFIRMED')::int AS total_bookings,
           COUNT(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled_bookings,
           COALESCE(SUM(amount) FILTER (WHERE status = 'CONFIRMED'), 0)::numeric AS total_revenue
         FROM bookings`
      ),
      db.query(
        `SELECT b.id, b.pnr, b.user_id, b.travel_date, b.amount, b.payment_method, b.payment_id,
                b.status, b.refund_amount, b.created_at, s.seat_number,
                bu.bus_number, bu.bus_name, bu.mode, r.name AS route_name
         FROM bookings b
         JOIN seats s ON s.id = b.seat_id
         JOIN buses bu ON bu.id = b.bus_id
         JOIN routes r ON r.id = bu.route_id
         ORDER BY b.created_at DESC
         LIMIT 50`
      ),
    ]);

    return res.json({
      routes: routesRes.rows,
      stations: stationsRes.rows,
      buses: busesRes.rows,
      policies: policiesRes.rows,
      stats: statsRes.rows[0],
      recentBookings: bookingsRes.rows,
    });
  } catch (err) {
    console.error('[Admin:overview] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load admin overview' });
  }
}

async function createRoute(req, res) {
  const name = String(req.body.name || '').trim();
  const code = String(req.body.code || '').trim().toUpperCase();
  const stops = Array.isArray(req.body.stops) ? req.body.stops : [];

  if (!name || !code || stops.length < 2) {
    return res.status(400).json({ error: 'Route name, unique code, and at least 2 stops are required.' });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const routeRes = await client.query(
      'INSERT INTO routes (name, code) VALUES ($1, $2) RETURNING *',
      [name, code]
    );
    const route = routeRes.rows[0];

    for (let i = 0; i < stops.length; i += 1) {
      const st = stops[i];
      await client.query(
        `INSERT INTO stations (route_id, name, stop_order, pickup_point, dropping_point)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          route.id,
          String(st.name).trim(),
          i + 1,
          String(st.pickup_point || `${st.name} Main Stand`).trim(),
          String(st.dropping_point || `${st.name} Central Drop`).trim(),
        ]
      );
    }

    await client.query('COMMIT');
    const io = req.app.get('io');
    if (io) io.emit('fleet_updated', { type: 'ROUTE_CREATED', routeId: route.id });

    return res.status(201).json({ success: true, route });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
}

async function upsertStation(req, res) {
  const routeId = Number(req.params.routeId);
  const name = String(req.body.name || '').trim();
  const stopOrder = Number(req.body.stop_order);
  const pickupPoint = String(req.body.pickup_point || `${name} Boarding Point`).trim();
  const droppingPoint = String(req.body.dropping_point || `${name} Dropping Point`).trim();

  if (!routeId || !name || !Number.isInteger(stopOrder) || stopOrder < 1) {
    return res.status(400).json({ error: 'Valid routeId, station name, and stop_order are required.' });
  }

  try {
    const { rows } = await db.query(
      `INSERT INTO stations (route_id, name, stop_order, pickup_point, dropping_point)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (route_id, stop_order) DO UPDATE
         SET name = EXCLUDED.name,
             pickup_point = EXCLUDED.pickup_point,
             dropping_point = EXCLUDED.dropping_point
       RETURNING *`,
      [routeId, name, stopOrder, pickupPoint, droppingPoint]
    );

    const io = req.app.get('io');
    if (io) io.emit('fleet_updated', { type: 'STATION_UPDATED', routeId });

    return res.json({ success: true, station: rows[0] });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
}

async function createBus(req, res) {
  const routeId = Number(req.body.route_id);
  const mode = String(req.body.mode || 'BUS').toUpperCase();
  const layoutType = String(req.body.layout_type || 'SEATER_2_2').toUpperCase();
  const busNumber = String(req.body.bus_number || '').trim().toUpperCase();
  const busName = String(req.body.bus_name || '').trim();
  const busType = String(req.body.bus_type || 'AC Sleeper').trim();
  const totalSeats = Number(req.body.total_seats || 40);
  const pricePerLeg = Number(req.body.price_per_leg || 250);
  const departureTime = String(req.body.departure_time || '21:00').trim();
  const arrivalTime = String(req.body.arrival_time || '06:30').trim();
  const isTatkal = Boolean(req.body.is_tatkal);

  if (!routeId || !busNumber || !busName || totalSeats < 4 || totalSeats > 80) {
    return res.status(400).json({
      error: 'route_id, unique bus_number, bus_name, and total_seats (4-80) are required.',
    });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const busRes = await client.query(
      `INSERT INTO buses (route_id, mode, layout_type, owner_id, bus_number, bus_name, bus_type, total_seats, price_per_leg, departure_time, arrival_time, is_tatkal)
       VALUES ($1, $2, $3, 'admin', $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [routeId, mode, layoutType, busNumber, busName, busType, totalSeats, pricePerLeg, departureTime, arrivalTime, isTatkal]
    );
    const bus = busRes.rows[0];

    await generateSeatsForVehicle(client, bus.id, layoutType, totalSeats);

    await client.query('COMMIT');
    const io = req.app.get('io');
    if (io) io.emit('fleet_updated', { type: 'BUS_CREATED', busId: bus.id });

    return res.status(201).json({ success: true, bus });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
}

async function updateBus(req, res) {
  const id = Number(req.params.id);
  const { price_per_leg, is_tatkal, is_active, departure_time, arrival_time } = req.body;

  try {
    const { rows } = await db.query(
      `UPDATE buses
       SET price_per_leg = COALESCE($1, price_per_leg),
           is_tatkal = COALESCE($2, is_tatkal),
           is_active = COALESCE($3, is_active),
           departure_time = COALESCE($4, departure_time),
           arrival_time = COALESCE($5, arrival_time)
       WHERE id = $6
       RETURNING *`,
      [price_per_leg ?? null, is_tatkal ?? null, is_active ?? null, departure_time ?? null, arrival_time ?? null, id]
    );

    if (rows.length === 0) return res.status(404).json({ error: 'Bus not found' });

    const io = req.app.get('io');
    if (io) io.emit('fleet_updated', { type: 'BUS_UPDATED', busId: id });

    return res.json({ success: true, bus: rows[0] });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
}

async function deleteBus(req, res) {
  const id = Number(req.params.id);
  try {
    await db.query('DELETE FROM buses WHERE id = $1', [id]);
    const io = req.app.get('io');
    if (io) io.emit('fleet_updated', { type: 'BUS_DELETED', busId: id });
    return res.json({ success: true });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
}

async function updatePolicies(req, res) {
  const updates = req.body.policies;
  if (!updates || typeof updates !== 'object') {
    return res.status(400).json({ error: 'policies object is required.' });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    for (const [key, value] of Object.entries(updates)) {
      await client.query(
        `INSERT INTO policies (key, value, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (key) DO UPDATE
           SET value = EXCLUDED.value, updated_at = NOW()`,
        [key, String(value)]
      );
    }
    await client.query('COMMIT');

    const io = req.app.get('io');
    if (io) io.emit('policy_updated', { updates });

    return res.json({ success: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
}

module.exports = {
  getAdminOverview,
  createRoute,
  upsertStation,
  createBus,
  updateBus,
  deleteBus,
  updatePolicies,
};
