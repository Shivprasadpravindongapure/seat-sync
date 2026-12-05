-- SeatSync v2 Multi-Route, Multi-Bus, Admin Policy & Concurrency Schema
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone VARCHAR(20) UNIQUE,
  email VARCHAR(255) UNIQUE,
  name VARCHAR(120),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS routes (
  id SERIAL PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  code VARCHAR(50) UNIQUE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stations (
  id SERIAL PRIMARY KEY,
  route_id INT NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  stop_order INT NOT NULL,
  pickup_point VARCHAR(200) NOT NULL DEFAULT 'Main Bus Stand',
  dropping_point VARCHAR(200) NOT NULL DEFAULT 'Central Terminal',
  UNIQUE (route_id, stop_order)
);

CREATE TABLE IF NOT EXISTS buses (
  id SERIAL PRIMARY KEY,
  route_id INT NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  bus_number VARCHAR(50) UNIQUE NOT NULL,
  bus_name VARCHAR(120) NOT NULL,
  bus_type VARCHAR(50) NOT NULL DEFAULT 'AC Sleeper',
  total_seats INT NOT NULL DEFAULT 40,
  price_per_leg NUMERIC(10, 2) NOT NULL DEFAULT 250,
  departure_time VARCHAR(20) NOT NULL DEFAULT '21:00',
  arrival_time VARCHAR(20) NOT NULL DEFAULT '06:30',
  is_tatkal BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seats (
  id SERIAL PRIMARY KEY,
  bus_id INT NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
  seat_number VARCHAR(10) NOT NULL,
  UNIQUE (bus_id, seat_number)
);

CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id INT NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
  seat_id INT NOT NULL REFERENCES seats(id) ON DELETE CASCADE,
  user_id VARCHAR(100) NOT NULL,
  from_order INT NOT NULL,
  to_order INT NOT NULL,
  boarding_point VARCHAR(200),
  dropping_point VARCHAR(200),
  amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  payment_method VARCHAR(40) DEFAULT 'UPI',
  payment_id VARCHAR(100),
  payment_status VARCHAR(20) NOT NULL DEFAULT 'PAID',
  idempotency_key VARCHAR(120) UNIQUE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CHECK (from_order < to_order)
);

CREATE INDEX IF NOT EXISTS idx_bookings_seat_segment
  ON bookings (seat_id, from_order, to_order);

CREATE INDEX IF NOT EXISTS idx_bookings_bus_segment
  ON bookings (bus_id, from_order, to_order);

CREATE TABLE IF NOT EXISTS policies (
  id SERIAL PRIMARY KEY,
  key VARCHAR(80) UNIQUE NOT NULL,
  value TEXT NOT NULL,
  description TEXT,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Seed Routes
INSERT INTO routes (name, code) VALUES
  ('Pune → Ahmedabad Express', 'PUNE-AHM'),
  ('Mumbai → Goa Coastal', 'MUM-GOA')
ON CONFLICT (code) DO NOTHING;

-- Seed Stations for Route 1 (Pune -> Ahmedabad)
INSERT INTO stations (route_id, name, stop_order, pickup_point, dropping_point)
SELECT r.id, v.name, v.stop_order, v.pickup_point, v.dropping_point
FROM routes r
JOIN (VALUES
  ('Pune', 1, 'Swargate Boarding Plaza', 'Wakad Highway Bypass'),
  ('Nashik', 2, 'Nashik CBS Gate 2', 'Dwarka Circle Drop'),
  ('Surat', 3, 'Adajan Bus Terminal', 'Kamrej Express Highway'),
  ('Ahmedabad', 4, 'Paldi Pickup Point', 'Geeta Mandir Central Hub')
) AS v(name, stop_order, pickup_point, dropping_point) ON r.code = 'PUNE-AHM'
ON CONFLICT (route_id, stop_order) DO NOTHING;

-- Seed Stations for Route 2 (Mumbai -> Goa)
INSERT INTO stations (route_id, name, stop_order, pickup_point, dropping_point)
SELECT r.id, v.name, v.stop_order, v.pickup_point, v.dropping_point
FROM routes r
JOIN (VALUES
  ('Mumbai', 1, 'Dadar TT Circle', 'Vashi Plaza'),
  ('Lonavala', 2, 'Lonavala Expressway Exit', 'Lonavala Bypass'),
  ('Kolhapur', 3, 'Kolhapur Central Stand', 'Tawade Hotel Drop'),
  ('Panaji (Goa)', 4, 'Mapusa Junction', 'Panaji Kadamba Terminal')
) AS v(name, stop_order, pickup_point, dropping_point) ON r.code = 'MUM-GOA'
ON CONFLICT (route_id, stop_order) DO NOTHING;

-- Seed Buses
INSERT INTO buses (route_id, bus_number, bus_name, bus_type, total_seats, price_per_leg, departure_time, arrival_time, is_tatkal)
SELECT r.id, v.bus_number, v.bus_name, v.bus_type, v.total_seats, v.price_per_leg, v.departure_time, v.arrival_time, v.is_tatkal
FROM routes r
JOIN (VALUES
  ('PUNE-AHM', 'MH-12-SS-1001', 'SeatSync Volvo 9600 Multi-Axle', 'AC Sleeper', 40, 250, '21:30', '07:15', false),
  ('PUNE-AHM', 'MH-12-SS-2045', 'ConfirmTkt Tatkal Superfast', 'Tatkal Express', 40, 320, '22:15', '06:45', true),
  ('PUNE-AHM', 'GJ-01-SS-3099', 'Deccan Queen Executive', 'AC Seater', 32, 200, '06:00', '15:30', false),
  ('MUM-GOA', 'MH-01-SS-4010', 'Konkan Coastal Sleeper', 'AC Sleeper', 40, 350, '20:00', '07:00', true)
) AS v(route_code, bus_number, bus_name, bus_type, total_seats, price_per_leg, departure_time, arrival_time, is_tatkal)
ON r.code = v.route_code
ON CONFLICT (bus_number) DO NOTHING;

-- Seed Seats for all seeded buses (4 seats per row: A1..J4 for 40, A1..H4 for 32)
INSERT INTO seats (bus_id, seat_number)
SELECT b.id, chr(65 + ((s.num - 1) / 4)) || (((s.num - 1) % 4) + 1)::text
FROM buses b
CROSS JOIN LATERAL generate_series(1, b.total_seats) AS s(num)
ON CONFLICT (bus_id, seat_number) DO NOTHING;

-- Seed Default Admin Policies
INSERT INTO policies (key, value, description) VALUES
  ('hold_ttl_seconds', '300', 'Duration in seconds a seat stays locked in Redis during checkout'),
  ('convenience_fee', '25', 'Platform convenience fee in INR per booking'),
  ('gst_percent', '5', 'GST percentage applied on base fare'),
  ('cancellation_policy', 'Free cancellation up to 6 hours before departure. 50% refund within 6 hours. Tatkal bookings are non-refundable.', 'Displayed on ticket checkout and route cards'),
  ('tatkal_policy', 'Tatkal Express buses use atomic Redis Lua locks with zero grace extensions to ensure fair flash-sale allocation.', 'Tatkal booking rule displayed to passengers')
ON CONFLICT (key) DO NOTHING;
