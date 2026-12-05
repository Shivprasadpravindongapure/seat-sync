# SeatSync — Real-Time Multi-Leg Transit & Seat Allocation Engine

A high-concurrency, real-time multi-route bus & Tatkal seat booking platform built with **Node.js, Express, Socket.io, PostgreSQL 16 (`SELECT ... FOR UPDATE`), Redis 7 (Atomic Lua scripts + Keyspace Notifications `Ex`), React 18 (Vite), and Tailwind CSS**.

---

## Key Features
- **Multi-Leg Segment Math:** Bookings store `(from_order, to_order)`. Two segments overlap iff `existing.from_order < requested.to_order AND existing.to_order > requested.from_order`, enabling the same seat to be reused across non-overlapping legs (e.g., `Pune → Nashik` and `Nashik → Ahmedabad`).
- **Two-Layer Concurrency Control:**
  1. **Redis Atomic Lua Hold:** `POST /api/seats/hold` atomically checks and locks all requested legs (`EX 300`). Only 1 concurrent request wins (`200 OK`); all others receive `409 Conflict`.
  2. **PostgreSQL ACID Transaction:** `POST /api/bookings/confirm` verifies Redis hold ownership, locks the seat row with `SELECT ... FOR UPDATE`, re-verifies zero overlapping bookings, inserts the booking, and releases the Redis hold.
- **Double-Click Idempotency:** Requires `Idempotency-Key` header, backed by Redis cache + PostgreSQL `UNIQUE(idempotency_key)`.
- **Auto-Release on Expiry:** Dedicated Redis subscriber listening to `__keyevent@0__:expired` emits `seat_updated` (`AVAILABLE`) via Socket.io when a hold expires.
- **Multi-Route & Multi-Bus Search:** Search by boarding & destination stations, filter by coach type (`AC Sleeper`, `AC Seater`, `Tatkal Express`), view real-time seat counts, and inspect boarding/dropping points.
- **Razorpay-Style Checkout:** Simulated UPI / Card / NetBanking / Wallet gateway with Base Fare + Convenience Fee + GST calculation and instant PNR receipt.
- **Admin Console (`/admin/login` → `/admin`):** Separate admin authentication to manage routes, boarding/dropping points, buses, seat counts, Tatkal tags, and platform policies in real time.
- **Authentication:** Mobile OTP (Twilio SMS) + Google Sign-In (Firebase Auth) backed by JWT.

---

## Setup Instructions

### 1. Configure Environment Variables
Copy the example files and fill in your credentials:
- `server/.env.example` → `server/.env` (Remote PostgreSQL `DATABASE_URL`, Upstash/Docker `REDIS_URL`, `JWT_SECRET`, `ADMIN_ID`/`ADMIN_PASSWORD`, `TWILIO_*`, `FIREBASE_*`)
- `client/.env.example` → `client/.env` (`VITE_API_BASE_URL`, `VITE_SOCKET_URL`, `VITE_FIREBASE_*`)

*(Optional)* To run Redis locally via Docker:
```bash
docker-compose up -d
```

### 2. Initialize PostgreSQL Schema & Seed Data
```bash
cd server
npm install
npm run migrate
```
Seeds `routes` (`Pune → Ahmedabad Express`, `Mumbai → Goa Coastal`), `stations` with pickup/dropping points, `buses` with auto-generated `seats`, and default `policies`.

### 3. Start Backend & Frontend
```bash
# Terminal 1 - Backend (http://localhost:5000)
cd server
npm run dev

# Terminal 2 - Frontend (http://localhost:5173)
cd client
npm install
npm run dev
```

---

## Running k6 Concurrency Load Tests

Install `k6` (`winget install k6` or `docker run --rm -i grafana/k6`), ensure the backend is running in `NODE_ENV=development`, and run:

### Test 1: 500–1,000 Concurrent VUs Race Condition Test
```bash
k6 run k6/concurrent-hold-test.js
# Or with 1,000 VUs:
k6 run -e VUS=1000 k6/concurrent-hold-test.js
```

### Test 2: 20x Simultaneous Double-Click Idempotency Test
```bash
k6 run k6/double-click-payment-test.js
```

### Verify 0 Overlapping Rows in PostgreSQL
```bash
cd server
npm run verify-db
```
