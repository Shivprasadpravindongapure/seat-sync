-- SeatSync PostgreSQL Schema & Seed Data
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone VARCHAR(20) UNIQUE,
  email VARCHAR(255) UNIQUE,
  name VARCHAR(120),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stations (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  stop_order INT UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS seats (
  id SERIAL PRIMARY KEY,
  seat_number VARCHAR(10) UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seat_id INT NOT NULL REFERENCES seats(id) ON DELETE CASCADE,
  user_id VARCHAR(100) NOT NULL,
  from_order INT NOT NULL,
  to_order INT NOT NULL,
  amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  payment_status VARCHAR(20) NOT NULL DEFAULT 'PAID',
  idempotency_key VARCHAR(120) UNIQUE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CHECK (from_order < to_order)
);

CREATE INDEX IF NOT EXISTS idx_bookings_seat_segment
  ON bookings (seat_id, from_order, to_order);

-- Seed Stations: 1: Pune, 2: Nashik, 3: Surat, 4: Ahmedabad
INSERT INTO stations (name, stop_order) VALUES
  ('Pune', 1),
  ('Nashik', 2),
  ('Surat', 3),
  ('Ahmedabad', 4)
ON CONFLICT (stop_order) DO NOTHING;

-- Seed 40 Seats: A1..J4
INSERT INTO seats (seat_number)
SELECT row_letter || col_num::text
FROM unnest(ARRAY['A','B','C','D','E','F','G','H','I','J']) AS row_letter
CROSS JOIN generate_series(1, 4) AS col_num
ON CONFLICT (seat_number) DO NOTHING;
