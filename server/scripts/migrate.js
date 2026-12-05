require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/config/db');

async function migrate() {
  const sqlPath = path.join(__dirname, '..', 'src', 'sql', 'init.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  console.log('[Migrate] Checking schema version and applying init.sql...');
  const client = await pool.connect();
  try {
    // Upgrade cleanly from v1 schema if buses table does not exist yet
    const { rows: busTable } = await client.query(
      "SELECT to_regclass('public.buses') AS exists"
    );
    if (!busTable[0].exists) {
      console.log('[Migrate] Upgrading v1 tables to v2 multi-bus schema...');
      await client.query('DROP TABLE IF EXISTS bookings, seats, stations CASCADE');
    }

    await client.query(sql);
    const { rows: routes } = await client.query('SELECT COUNT(*)::int AS count FROM routes');
    const { rows: buses } = await client.query('SELECT COUNT(*)::int AS count FROM buses');
    const { rows: stations } = await client.query('SELECT COUNT(*)::int AS count FROM stations');
    const { rows: seats } = await client.query('SELECT COUNT(*)::int AS count FROM seats');
    console.log(
      `[Migrate] Success! Routes: ${routes[0].count}, Buses: ${buses[0].count}, Stations: ${stations[0].count}, Seats: ${seats[0].count}`
    );
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch((err) => {
  console.error('[Migrate] Failed:', err.message);
  process.exit(1);
});
