# SeatSync — Real-Time Multi-Leg Transit & Seat Allocation Engine

A high-concurrency, real-time seat booking engine built with **Node.js, Express, Socket.io, PostgreSQL 16 (`SELECT ... FOR UPDATE`), Redis 7 (Atomic Lua scripts + Keyspace Notifications `Ex`), React 18 (Vite), and Tailwind CSS**.

---

## Architecture Highlights
- **Multi-Leg Segment Math:** Bookings store `(from_order, to_order)`. Two segments overlap iff `existing.from_order < requested.to_order AND existing.to_order > requested.from_order`, allowing the same seat to be reused across non-overlapping legs (e.g., `Pune → Nashik` and `Nashik → Ahmedabad`).
- **Two-Layer Concurrency Control:**
  1. **Redis Atomic Lua Hold:** `POST /api/seats/hold` atomically checks and locks all requested legs (`EX 300`). Only 1 concurrent request wins (`200 OK`); all others get `409 Conflict`.
  2. **PostgreSQL ACID Transaction:** `POST /api/bookings/confirm` verifies Redis hold ownership, locks the seat row with `SELECT ... FOR UPDATE`, re-verifies zero overlapping bookings, inserts the booking, and releases the Redis hold.
- **Double-Click Idempotency:** Requires `Idempotency-Key` header, backed by both Redis cache and PostgreSQL `UNIQUE(idempotency_key)`.
- **Auto-Release on Expiry:** Dedicated Redis subscriber listening to `__keyevent@0__:expired` emits `seat_updated` (`AVAILABLE`) via Socket.io when a 5-minute hold expires.

---

## Setup Instructions

### 1. Start Redis (Docker) or use Remote Redis (Upstash)
This project uses a **remote PostgreSQL** URL (Neon / Supabase / Render / Railway) and **Redis 7** (via Docker or Upstash).
To start local Redis with Keyspace Notifications enabled:
```bash
docker-compose up -d
```

### 2. Configure Environment Variables
Copy the example files and fill in your credentials:
- `server/.env.example` → `server/.env`
- `client/.env.example` → `client/.env`

### 3. Initialize PostgreSQL Schema & Seed Data
```bash
cd server
npm install
npm run migrate
```
This creates `users`, `stations` (`Pune`, `Nashik`, `Surat`, `Ahmedabad`), `seats` (`A1`–`J4`), and `bookings`.

### 4. Start Backend & Frontend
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

Make sure the backend is running in `NODE_ENV=development` and `k6` is installed (`winget install k6` or `docker run --rm -i grafana/k6`).

### Test 1: 500–1,000 Concurrent VUs Race Condition Test
```bash
k6 run k6/concurrent-hold-test.js
# Or with 1,000 VUs:
k6 run -e VUS=1000 k6/concurrent-hold-test.js
```
Then verify 0 overlapping rows in PostgreSQL:
```bash
cd server
npm run verify-db
```

### Test 2: 20x Simultaneous Double-Click Idempotency Test
```bash
k6 run k6/double-click-payment-test.js
cd server
npm run verify-db
```
