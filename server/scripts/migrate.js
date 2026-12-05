require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/config/db');

async function migrate() {
  const sqlPath = path.join(__dirname, '..', 'src', 'sql', 'init.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  console.log('[Migrate] Applying init.sql to PostgreSQL...');
  const client = await pool.connect();
  try {
    await client.query(sql);
    const { rows: stations } = await client.query('SELECT COUNT(*)::int AS count FROM stations');
    const { rows: seats } = await client.query('SELECT COUNT(*)::int AS count FROM seats');
    console.log(`[Migrate] Success! Stations: ${stations[0].count}, Seats: ${seats[0].count}`);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch((err) => {
  console.error('[Migrate] Failed:', err.message);
  process.exit(1);
});
