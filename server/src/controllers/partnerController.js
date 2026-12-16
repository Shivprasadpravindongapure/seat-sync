const db = require('../config/db');
const { generateSeatsForVehicle } = require('../utils/seatGenerator');

async function getPartnerVehicles(req, res) {
  try {
    const { rows } = await db.query(
      `SELECT b.*, r.name AS route_name, r.code AS route_code
       FROM buses b
       JOIN routes r ON r.id = b.route_id
       WHERE b.owner_id = $1
       ORDER BY b.created_at DESC`,
      [String(req.user.id)]
    );
    return res.json({ vehicles: rows });
  } catch (err) {
    console.error('[Partner:list] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load partner vehicles' });
  }
}

async function createPartnerVehicle(req, res) {
  const routeId = Number(req.body.route_id);
  const mode = String(req.body.mode || 'BUS').toUpperCase();
  const layoutType = String(req.body.layout_type || 'SEATER_2_2').toUpperCase();
  const busNumber = String(req.body.bus_number || '').trim().toUpperCase();
  const busName = String(req.body.bus_name || '').trim();
  const busType = String(req.body.bus_type || 'AC Sleeper').trim();
  const totalSeats = Number(req.body.total_seats || 32);
  const pricePerLeg = Number(req.body.price_per_leg || 300);
  const departureTime = String(req.body.departure_time || '20:30').trim();
  const arrivalTime = String(req.body.arrival_time || '06:00').trim();
  const isTatkal = Boolean(req.body.is_tatkal);

  const validModes = ['BUS', 'TRAIN', 'FLIGHT', 'TRAVELS'];
  const validLayouts = ['SEATER_2_2', 'SLEEPER_2_1', 'TRAIN_3AC', 'FLIGHT_3_3'];

  if (!validModes.includes(mode) || !validLayouts.includes(layoutType)) {
    return res.status(400).json({ error: 'Invalid transport mode or layout type.' });
  }
  if (!routeId || !busNumber || !busName || totalSeats < 8 || totalSeats > 72) {
    return res.status(400).json({
      error: 'route_id, unique vehicle number, name, and total_seats (8-72) are required.',
    });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const busRes = await client.query(
      `INSERT INTO buses (
         route_id, mode, layout_type, owner_id, bus_number, bus_name,
         bus_type, total_seats, price_per_leg, departure_time, arrival_time, is_tatkal
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        routeId,
        mode,
        layoutType,
        String(req.user.id),
        busNumber,
        busName,
        busType,
        totalSeats,
        pricePerLeg,
        departureTime,
        arrivalTime,
        isTatkal,
      ]
    );
    const vehicle = busRes.rows[0];
    await generateSeatsForVehicle(client, vehicle.id, layoutType, totalSeats);
    await client.query('COMMIT');

    const io = req.app.get('io');
    if (io) io.emit('fleet_updated', { type: 'PARTNER_VEHICLE_ADDED', busId: vehicle.id });

    return res.status(201).json({ success: true, vehicle });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
}

module.exports = {
  getPartnerVehicles,
  createPartnerVehicle,
};
