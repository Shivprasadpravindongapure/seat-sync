-- SeatSync v3: Multi-Mode (Bus, Train, Flight, Travels), Multi-Leg, Waitlist & Partner Schema
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone VARCHAR(20) UNIQUE,
  email VARCHAR(255) UNIQUE,
  name VARCHAR(120),
  password_hash VARCHAR(255),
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
  pickup_point VARCHAR(200) NOT NULL DEFAULT 'Main Stand',
  dropping_point VARCHAR(200) NOT NULL DEFAULT 'Central Terminal',
  UNIQUE (route_id, stop_order)
);

CREATE TABLE IF NOT EXISTS buses (
  id SERIAL PRIMARY KEY,
  route_id INT NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  mode VARCHAR(20) NOT NULL DEFAULT 'BUS', -- BUS | TRAIN | FLIGHT | TRAVELS
  layout_type VARCHAR(30) NOT NULL DEFAULT 'SEATER_2_2', -- SEATER_2_2 | SLEEPER_2_1 | TRAIN_3AC | FLIGHT_3_3
  owner_id VARCHAR(100),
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
  seat_number VARCHAR(15) NOT NULL,
  deck VARCHAR(15) DEFAULT 'LOWER', -- LOWER | UPPER | MAIN
  berth_type VARCHAR(20) DEFAULT 'SEAT', -- LB | MB | UB | SL | SU | WINDOW | AISLE | MIDDLE | SLEEPER
  UNIQUE (bus_id, seat_number)
);

CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pnr VARCHAR(20) UNIQUE,
  bus_id INT NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
  seat_id INT NOT NULL REFERENCES seats(id) ON DELETE CASCADE,
  user_id VARCHAR(100) NOT NULL,
  travel_date DATE NOT NULL DEFAULT CURRENT_DATE,
  from_order INT NOT NULL,
  to_order INT NOT NULL,
  boarding_point VARCHAR(200),
  dropping_point VARCHAR(200),
  passenger_details JSONB,
  amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  payment_method VARCHAR(40) DEFAULT 'UPI',
  payment_id VARCHAR(100),
  payment_status VARCHAR(20) NOT NULL DEFAULT 'PAID',
  refund_status VARCHAR(20) NOT NULL DEFAULT 'NONE',
  refund_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  idempotency_key VARCHAR(120) UNIQUE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CHECK (from_order < to_order)
);

CREATE INDEX IF NOT EXISTS idx_bookings_seat_segment
  ON bookings (seat_id, travel_date, from_order, to_order);

CREATE INDEX IF NOT EXISTS idx_bookings_bus_segment
  ON bookings (bus_id, travel_date, from_order, to_order);

CREATE INDEX IF NOT EXISTS idx_bookings_user
  ON bookings (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS policies (
  id SERIAL PRIMARY KEY,
  key VARCHAR(80) UNIQUE NOT NULL,
  value TEXT NOT NULL,
  description TEXT,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Seed Routes
INSERT INTO routes (name, code) VALUES
  ('Pune → Ahmedabad Corridor', 'PUNE-AHM'),
  ('Mumbai → Goa Coastal', 'MUM-GOA'),
  ('Delhi → Udaipur Royal', 'DEL-UDR')
ON CONFLICT (code) DO NOTHING;

-- Seed Stations for Route 1 (Pune -> Ahmedabad)
INSERT INTO stations (route_id, name, stop_order, pickup_point, dropping_point)
SELECT r.id, v.name, v.stop_order, v.pickup_point, v.dropping_point
FROM routes r
JOIN (VALUES
  ('Pune', 1, 'Swargate Boarding Plaza / Pune Jn', 'Wakad Highway Bypass'),
  ('Nashik', 2, 'Nashik Road / CBS Gate 2', 'Dwarka Circle Drop'),
  ('Surat', 3, 'Surat Central / Adajan Terminal', 'Kamrej Express Highway'),
  ('Ahmedabad', 4, 'Paldi / Kalupur Terminal', 'Geeta Mandir / Airport T1')
) AS v(name, stop_order, pickup_point, dropping_point) ON r.code = 'PUNE-AHM'
ON CONFLICT (route_id, stop_order) DO NOTHING;

-- Seed Stations for Route 2 (Mumbai -> Goa)
INSERT INTO stations (route_id, name, stop_order, pickup_point, dropping_point)
SELECT r.id, v.name, v.stop_order, v.pickup_point, v.dropping_point
FROM routes r
JOIN (VALUES
  ('Mumbai', 1, 'Dadar TT / CSMT / BOM T2', 'Vashi Plaza'),
  ('Lonavala', 2, 'Lonavala Expressway Exit', 'Lonavala Station'),
  ('Kolhapur', 3, 'Kolhapur Central Stand', 'Tawade Hotel Drop'),
  ('Goa', 4, 'Mapusa / Madgaon Jn', 'Panaji Kadamba / GOI Airport')
) AS v(name, stop_order, pickup_point, dropping_point) ON r.code = 'MUM-GOA'
ON CONFLICT (route_id, stop_order) DO NOTHING;

-- Seed Stations for Route 3 (Delhi -> Udaipur)
INSERT INTO stations (route_id, name, stop_order, pickup_point, dropping_point)
SELECT r.id, v.name, v.stop_order, v.pickup_point, v.dropping_point
FROM routes r
JOIN (VALUES
  ('Delhi', 1, 'Kashmere Gate ISBT / NDLS / DEL T3', 'Dhaula Kuan'),
  ('Jaipur', 2, 'Sindhi Camp / Jaipur Jn', 'Narayan Singh Circle'),
  ('Ajmer', 3, 'Ajmer Sharif Bus Stand', 'Ajmer Bypass'),
  ('Udaipur', 4, 'Udiapole Central', 'Reti Stand / UDR Airport')
) AS v(name, stop_order, pickup_point, dropping_point) ON r.code = 'DEL-UDR'
ON CONFLICT (route_id, stop_order) DO NOTHING;

-- Seed Vehicles across all 4 modes (Bus, Train, Flight, Travels)
-- Note: Bus 1 is SEATER_2_2 with 40 seats (IDs 1..40) so seatId=1 is A1 for k6 compatibility
INSERT INTO buses (route_id, mode, layout_type, bus_number, bus_name, bus_type, total_seats, price_per_leg, departure_time, arrival_time, is_tatkal)
SELECT r.id, v.mode, v.layout_type, v.bus_number, v.bus_name, v.bus_type, v.total_seats, v.price_per_leg, v.departure_time, v.arrival_time, v.is_tatkal
FROM routes r
JOIN (VALUES
  ('PUNE-AHM', 'BUS', 'SEATER_2_2', 'MH-12-SS-2045', 'ConfirmTkt Tatkal Superfast', 'Tatkal Express', 40, 320, '22:15', '06:45', true),
  ('PUNE-AHM', 'BUS', 'SLEEPER_2_1', 'MH-12-SS-1001', 'SeatSync Volvo 9600 Multi-Axle', 'AC Sleeper (2+1)', 30, 380, '21:30', '07:15', false),
  ('PUNE-AHM', 'TRAIN', 'TRAIN_3AC', '12297-DURONTO', 'Pune - Ahmedabad Duronto Express', '3AC Tier', 32, 240, '21:35', '05:55', true),
  ('PUNE-AHM', 'FLIGHT', 'FLIGHT_3_3', '6E-512', 'IndiGo 6E-512 Non-Stop', 'Economy (A320)', 36, 1450, '08:10', '09:35', false),
  ('PUNE-AHM', 'TRAVELS', 'SEATER_2_2', 'MH-12-TR-7788', 'Sahyadri Force Urbania Luxury', 'Executive 16-Seater', 16, 420, '06:30', '15:00', false),
  ('MUM-GOA', 'BUS', 'SLEEPER_2_1', 'MH-01-SS-4010', 'Konkan Coastal AC Sleeper', 'AC Sleeper (2+1)', 30, 390, '20:00', '07:00', true),
  ('MUM-GOA', 'TRAIN', 'TRAIN_3AC', '12051-JANSHATABDI', 'Jan Shatabdi Konkan Express', 'Chair Car / 3AC', 32, 210, '05:25', '14:10', false),
  ('MUM-GOA', 'FLIGHT', 'FLIGHT_3_3', 'AI-663', 'Air India Coastal Hopper', 'Economy', 36, 1650, '11:20', '12:35', false),
  ('DEL-UDR', 'BUS', 'SLEEPER_2_1', 'RJ-27-SS-8801', 'Mewar Royal Volvo Sleeper', 'AC Sleeper (2+1)', 30, 350, '21:00', '07:30', false),
  ('DEL-UDR', 'TRAIN', 'TRAIN_3AC', '12963-MEWAR', 'Mewar Superfast Express', '3AC Tier', 32, 260, '18:25', '07:15', true)
) AS v(route_code, mode, layout_type, bus_number, bus_name, bus_type, total_seats, price_per_leg, departure_time, arrival_time, is_tatkal)
ON r.code = v.route_code
ON CONFLICT (bus_number) DO NOTHING;

-- Seed Seats for SEATER_2_2 (A1..J4)
INSERT INTO seats (bus_id, seat_number, deck, berth_type)
SELECT b.id,
       chr(65 + ((s.num - 1) / 4)) || (((s.num - 1) % 4) + 1)::text,
       'MAIN',
       CASE WHEN ((s.num - 1) % 4) IN (0, 3) THEN 'WINDOW' ELSE 'AISLE' END
FROM buses b
CROSS JOIN LATERAL generate_series(1, b.total_seats) AS s(num)
WHERE b.layout_type = 'SEATER_2_2'
ON CONFLICT (bus_id, seat_number) DO NOTHING;

-- Seed Seats for SLEEPER_2_1 (Lower L1..L15, Upper U1..U15)
INSERT INTO seats (bus_id, seat_number, deck, berth_type)
SELECT b.id,
       CASE WHEN s.num <= (b.total_seats / 2) THEN 'L' || s.num::text ELSE 'U' || (s.num - (b.total_seats / 2))::text END,
       CASE WHEN s.num <= (b.total_seats / 2) THEN 'LOWER' ELSE 'UPPER' END,
       'SLEEPER'
FROM buses b
CROSS JOIN LATERAL generate_series(1, b.total_seats) AS s(num)
WHERE b.layout_type = 'SLEEPER_2_1'
ON CONFLICT (bus_id, seat_number) DO NOTHING;

-- Seed Seats for TRAIN_3AC (8-berth bays: LB, MB, UB, LB, MB, UB, SL, SU)
INSERT INTO seats (bus_id, seat_number, deck, berth_type)
SELECT b.id,
       'B1-' || s.num::text,
       'COACH-B1',
       (ARRAY['LB','MB','UB','LB','MB','UB','SL','SU'])[((s.num - 1) % 8) + 1]
FROM buses b
CROSS JOIN LATERAL generate_series(1, b.total_seats) AS s(num)
WHERE b.layout_type = 'TRAIN_3AC'
ON CONFLICT (bus_id, seat_number) DO NOTHING;

-- Seed Seats for FLIGHT_3_3 (1A..6F)
INSERT INTO seats (bus_id, seat_number, deck, berth_type)
SELECT b.id,
       (((s.num - 1) / 6) + 1)::text || (ARRAY['A','B','C','D','E','F'])[((s.num - 1) % 6) + 1],
       'CABIN',
       CASE
         WHEN ((s.num - 1) % 6) IN (0, 5) THEN 'WINDOW'
         WHEN ((s.num - 1) % 6) IN (1, 4) THEN 'MIDDLE'
         ELSE 'AISLE'
       END
FROM buses b
CROSS JOIN LATERAL generate_series(1, b.total_seats) AS s(num)
WHERE b.layout_type = 'FLIGHT_3_3'
ON CONFLICT (bus_id, seat_number) DO NOTHING;

-- Seed Default Admin Policies
INSERT INTO policies (key, value, description) VALUES
  ('hold_ttl_seconds', '300', 'Duration in seconds a seat stays locked in Redis during checkout'),
  ('convenience_fee', '25', 'Platform convenience fee in INR per booking'),
  ('gst_percent', '5', 'GST percentage applied on base fare'),
  ('cancellation_policy', 'Free cancellation up to 6 hours before departure (85% instant refund). Tatkal bookings receive 0% refund.', 'Displayed on ticket checkout and route cards'),
  ('tatkal_policy', 'Tatkal bookings use atomic Redis Lua locks + Redis Sorted Set Waitlist for fair flash-sale allocation.', 'Tatkal booking rule displayed to passengers')
ON CONFLICT (key) DO NOTHING;
