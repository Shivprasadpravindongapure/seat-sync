require('dotenv').config();
const { pool } = require('../src/config/db');

async function verifyDb() {
  console.log('=== SeatSync PostgreSQL Concurrency & Integrity Verification ===');
  const client = await pool.connect();
  try {
    const overlapQuery = `
      SELECT
        b1.id AS booking_1_id,
        b2.id AS booking_2_id,
        s.seat_number,
        b1.user_id AS user_1,
        b2.user_id AS user_2,
        b1.from_order AS b1_from,
        b1.to_order AS b1_to,
        b2.from_order AS b2_from,
        b2.to_order AS b2_to
      FROM bookings b1
      JOIN bookings b2
        ON b1.seat_id = b2.seat_id
       AND b1.id < b2.id
       AND b1.status = 'CONFIRMED'
       AND b2.status = 'CONFIRMED'
       AND b1.from_order < b2.to_order
       AND b1.to_order > b2.from_order
      JOIN seats s ON s.id = b1.seat_id;
    `;

    const { rows: overlaps } = await client.query(overlapQuery);
    const { rows: summary } = await client.query(`
      SELECT
        COUNT(*)::int AS total_bookings,
        COUNT(DISTINCT seat_id)::int AS distinct_seats_booked,
        COUNT(DISTINCT idempotency_key)::int AS distinct_idempotency_keys
      FROM bookings
      WHERE status = 'CONFIRMED';
    `);

    const stats = summary[0];
    console.log(`Total Confirmed Bookings : ${stats.total_bookings}`);
    console.log(`Distinct Seats Booked    : ${stats.distinct_seats_booked}`);
    console.log(`Distinct Idempotency Keys: ${stats.distinct_idempotency_keys}`);
    console.log(`Overlapping Double-Books : ${overlaps.length}`);

    if (overlaps.length > 0) {
      console.error('❌ DOUBLE-BOOKINGS DETECTED:', JSON.stringify(overlaps, null, 2));
      process.exitCode = 1;
    } else {
      console.log('✅ PASS: 0 overlapping bookings found in PostgreSQL.');
    }
  } finally {
    client.release();
    await pool.end();
  }
}

verifyDb().catch((err) => {
  console.error('❌ Verification failed:', err.message);
  process.exit(1);
});
