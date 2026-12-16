require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/config/db');

async function migrate() {
  const sqlPath = path.join(__dirname, '..', 'src', 'sql', 'init.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  console.log('[Migrate] Checking schema version and applying init.sql (v3)...');
  const client = await pool.connect();
  try {
    const { rows: colCheck } = await client.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'buses' AND column_name = 'layout_type'
    `);
    if (colCheck.length === 0) {
      console.log('[Migrate] Upgrading tables to v3 multi-mode schema...');
      await client.query('DROP TABLE IF EXISTS bookings, seats, buses, stations, routes CASCADE');
    }

    await client.query(sql);
    await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255)');
    const { rows: routes } = await client.query('SELECT COUNT(*)::int AS count FROM routes');
    const { rows: buses } = await client.query('SELECT COUNT(*)::int AS count FROM buses');
    const { rows: seats } = await client.query('SELECT COUNT(*)::int AS count FROM seats');
    console.log(
      `[Migrate] Success! Routes: ${routes[0].count}, Vehicles: ${buses[0].count}, Seats: ${seats[0].count}`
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
