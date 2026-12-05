# SeatSync — Real-Time Multi-Leg Transit & Seat Allocation Engine

A high-concurrency, real-time seat booking engine built to solve **race conditions, overlapping multi-leg route bookings, and flash-traffic spikes** (IRCTC / RedBus Tatkal-style).

---

## 1. Problem Statement & Solution

### The Problem
1. **Multi-Leg Seat Wastage:** On a route `Pune (1) → Nashik (2) → Surat (3) → Ahmedabad (4)`, naive booking apps mark Seat 12 as `is_booked = true` for the entire trip. If User A books `1 → 2`, User B should still be able to book the *same* Seat 12 for `2 → 4`.
2. **Simultaneous Clicks (Race Conditions):** When two users click "Book Seat 12" for overlapping segments (`1 → 3` and `2 → 4`) at the exact same millisecond, a standard `SELECT` followed by `INSERT` lets both users pass the availability check, causing a **double-booking**.
3. **Abandoned Checkouts:** If a user selects a seat and closes their browser before paying, the seat must not stay locked forever.

### The Solution
1. **Segment Overlap Math:** Store every booking with `(from_order, to_order)`. Two segments overlap if and only if:
   ```sql
   existing.from_order < requested.to_order AND existing.to_order > requested.from_order
   ```
2. **Two-Layer Concurrency Control:**
   * **Layer 1 (Fast In-Memory Hold):** Redis atomic locks (`SET key value NX EX 300`) grant an exclusive 5-minute checkout hold to the first millisecond winner and instantly reject all other concurrent clicks with `409 Conflict`.
   * **Layer 2 (ACID Source of Truth):** On payment confirmation, PostgreSQL runs a transaction with pessimistic row-level locking (`SELECT * FROM seats WHERE id = $1 FOR UPDATE`) to verify zero overlaps before inserting the permanent booking.
3. **Real-Time State Sync:** Socket.io broadcasts `seat_updated` events to all connected clients whenever a seat is held, booked, or released upon TTL expiration.

---

## 2. Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 18 (Vite) + JavaScript + Tailwind CSS | Minimal, fast interactive seat map & concurrency simulator |
| **Backend** | Node.js + Express.js | REST API, business logic, and WebSocket server |
| **Primary Database** | PostgreSQL 16 (`pg` driver) | ACID transactions, row-level locks (`FOR UPDATE`), relational integrity |
| **Cache & Locking** | Redis 7 (`ioredis`) | Distributed atomic locks (`NX`), TTL auto-expiry, Keyspace Notifications |
| **Real-Time** | Socket.io | Live seat status broadcasting across all connected browsers |
| **Load Testing** | k6 | Stress-testing 500–1,000+ concurrent requests to prove 0% double-bookings |
| **DevOps** | Docker & Docker Compose | One-command local PostgreSQL + Redis + Backend setup |

---

## 3. Required API Keys & Environment Variables

**No paid third-party API keys are required.** Everything runs on standard PostgreSQL, Redis, and WebSockets.

### Backend (`server/.env`)
```env
# Server
NODE_ENV=development
PORT=5000
CLIENT_URL=http://localhost:5173

# PostgreSQL (Local Docker or Cloud e.g., Neon / Supabase / Render)
DATABASE_URL=postgresql://seatsync:seatsync_pass@localhost:5432/seatsync_db

# Redis (Local Docker or Cloud e.g., Upstash / Redis Cloud)
REDIS_URL=redis://localhost:6379

# Concurrency & Hold Configuration
SEAT_HOLD_TTL_SECONDS=300
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=100
```

### Frontend (`client/.env`)
```env
VITE_API_BASE_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
```

---

## 4. Project Folder Structure

```text
seatsync/
├── docker-compose.yml          # Spins up PostgreSQL + Redis locally
├── k6/
│   └── load-test.js            # 500-VU concurrency stress test script
├── server/
│   ├── src/
│   │   ├── config/
│   │   │   ├── db.js           # PostgreSQL connection pool
│   │   │   └── redis.js        # Redis client + subscriber for TTL expiry
│   │   ├── controllers/
│   │   │   ├── seatController.js
│   │   │   └── bookingController.js
│   │   ├── middleware/
│   │   │   ├── rateLimiter.js  # Redis-backed rate limiter
│   │   │   └── idempotency.js  # Prevents duplicate charges on retries
│   │   ├── routes/
│   │   │   └── api.js
│   │   ├── sockets/
│   │   │   └── socketHandler.js
│   │   ├── sql/
│   │   │   └── init.sql        # Schema + seed data (stations & 40 seats)
│   │   └── index.js            # Express + Socket.io entry point
│   ├── .env.example
│   └── package.json
└── client/
    ├── src/
    │   ├── components/
    │   │   ├── RouteSelector.jsx
    │   │   ├── SeatGrid.jsx
    │   │   ├── HoldTimerModal.jsx
    │   │   └── StressTestPanel.jsx
    │   ├── pages/
    │   │   ├── BookingPage.jsx
    │   │   ├── SimulatorPage.jsx
    │   │   └── AuditLogPage.jsx
    │   ├── services/
    │   │   ├── api.js
    │   │   └── socket.js
    │   └── App.jsx
    ├── .env.example
    └── package.json
```

---

## 5. Backend Architecture Details

### Database Schema (`server/src/sql/init.sql`)
```sql
CREATE TABLE stations (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  stop_order INT UNIQUE NOT NULL
);

CREATE TABLE seats (
  id SERIAL PRIMARY KEY,
  seat_number VARCHAR(10) UNIQUE NOT NULL -- e.g., "A1", "A2", ... "J4"
);

CREATE TABLE bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seat_id INT NOT NULL REFERENCES seats(id),
  user_id VARCHAR(100) NOT NULL,
  from_order INT NOT NULL,
  to_order INT NOT NULL,
  idempotency_key VARCHAR(100) UNIQUE NOT NULL,
  status VARCHAR(20) DEFAULT 'CONFIRMED',
  created_at TIMESTAMP DEFAULT NOW(),
  CHECK (from_order < to_order)
);

CREATE INDEX idx_bookings_seat_segment ON bookings (seat_id, from_order, to_order);
```

### REST API Endpoints
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/stations` | Returns ordered list of stations for dropdowns. |
| `GET` | `/api/seats?from=1&to=3` | Returns all 40 seats with real-time status (`AVAILABLE`, `HELD`, `BOOKED`) by merging PostgreSQL bookings + active Redis holds. |
| `POST` | `/api/seats/hold` | Body: `{ seatId, fromOrder, toOrder, userId }`. Acquires atomic Redis lock for overlapping segments. Returns `200 OK` + `expiresAt` or `409 Conflict`. |
| `POST` | `/api/bookings/confirm` | Header: `Idempotency-Key`. Body: `{ seatId, fromOrder, toOrder, userId }`. Verifies Redis lock ownership → runs PostgreSQL `FOR UPDATE` transaction → inserts booking → deletes Redis lock → emits `seat_updated`. |
| `DELETE` | `/api/seats/hold` | Releases a hold early if the user cancels checkout. |
| `GET` | `/api/bookings/logs` | Returns recent confirmed bookings and live stats for the Audit Log page. |
| `POST` | `/api/admin/reset` | Clears bookings and Redis locks (useful for live demos). |

### Real-Time Socket.io Events
* **Client → Server:** `join_route` (subscribes client to live updates).
* **Server → Client:** `seat_updated` — Payload: `{ seatId, fromOrder, toOrder, status: "HELD" | "BOOKED" | "AVAILABLE", userId }`.
* **TTL Auto-Release:** Enable Redis Keyspace Notifications (`CONFIG SET notify-keyspace-events Ex`). A dedicated Redis subscriber listens to `__keyevent@0__:expired`. When a hold key expires after 5 minutes, the server automatically emits `seat_updated` with `status: "AVAILABLE"`.

---

## 6. Frontend Pages & Functionality

Keep the UI clean and focused on demonstrating system design—no unnecessary login/signup flows (generate a random `userId` in `localStorage` per browser tab so you can test multi-user concurrency by opening 2 tabs side-by-side).

### Page 1: Live Booking Dashboard (`/`)
* **Route Selector:** Dropdowns for `From Station` and `To Station` (disables invalid routes where `from >= to`).
* **Interactive 4×10 Seat Grid:**
  * 🟢 **Green (`AVAILABLE`):** Clickable to initiate a 5-minute hold.
  * 🟡 **Yellow (`HELD`):** Locked by another user (disabled) or held by you (shows countdown timer).
  * 🔴 **Red (`BOOKED`):** Permanently booked for an overlapping segment (disabled).
* **Checkout Drawer / Modal:** Shows live 5:00 countdown timer, selected segment, and **"Confirm Booking"** / **"Cancel Hold"** buttons.

### Page 2: Concurrency Stress-Test Simulator (`/simulator`)
* **Target Picker:** Choose any available seat and route segment.
* **Burst Controls:** Choose `10`, `50`, or `100` simultaneous virtual users.
* **Fire Concurrent Requests Button:** Uses `Promise.all()` to fire `N` simultaneous `POST /api/seats/hold` requests at the exact same millisecond.
* **Live Results Card:** Displays:
  * Total Requests Sent (e.g., `50`)
  * Winners (`1` — HTTP 200)
  * Clean Rejections (`49` — HTTP 409 Conflict)
  * Server Errors (`0` — HTTP 500)
  * Average & p95 Response Time (ms)

### Page 3: Live Audit & Segment Viewer (`/audit`)
* **Segment Occupancy Table:** Shows how a single seat (e.g., `Seat A1`) is reused across multiple non-overlapping bookings (`Pune → Nashik` by User 1, `Nashik → Ahmedabad` by User 2).
* **Reset Demo Button:** One-click reset to clear the database and Redis for fresh recruiter demos.

---

## 7. Edge Cases & How SeatSync Handles Them

| Edge Case | What Could Go Wrong | How SeatSync Solves It |
| :--- | :--- | :--- |
| **1. Overlapping Segment Race** | User A holds `1 → 3` while User B holds `2 → 4` at the same millisecond. | Lock per individual leg in Redis using a **Redis Lua Script** that checks & locks legs `[1-2, 2-3]` atomically—all or nothing. |
| **2. Double-Click on "Confirm Pay"** | User clicks "Confirm" twice; server creates two bookings or throws a 500 error. | Require a unique `Idempotency-Key` header on `/confirm`. If the same key arrives twice, return the original `200 OK` booking without re-running the transaction. |
| **3. Payment Completes After Hold Expires** | User takes 5 min 10 sec to pay; Redis hold expired and User B grabbed the seat. | `/confirm` checks Redis lock ownership *and* re-verifies segment overlap inside the PostgreSQL `FOR UPDATE` transaction. If User B booked it, User A gets `409 Conflict` (triggering refund logic). |
| **4. Redis Crash / Restart** | Redis loses in-memory holds during a restart. | PostgreSQL remains the **ACID source of truth**. Even without Redis, `SELECT ... FOR UPDATE` in PostgreSQL guarantees 0% double-bookings. |
| **5. WebSocket Disconnect** | User's Wi-Fi drops for 10 seconds and misses `seat_updated` events. | On Socket.io `reconnect`, React automatically refetches `GET /api/seats` to re-sync the grid with the server. |
| **6. Bot / Spam Traffic** | A script hammers `/api/seats/hold` 500 times/sec from one IP. | Redis-backed Sliding Window / Token Bucket rate limiter returns `429 Too Many Requests`. |

---

## 8. Development to Production Roadmap

### Phase 1: Local Development (Docker)
1. Run `docker-compose up -d` to start PostgreSQL (`5432`) and Redis (`6379`).
2. Run `init.sql` to create tables and seed 4 stations + 40 seats.
3. Start backend (`npm run dev` in `/server`) and frontend (`npm run dev` in `/client`).
4. Open two browser tabs side-by-side to verify real-time yellow/red seat updates.

### Phase 2: Automated Concurrency Verification (k6)
Run the k6 load test against your local server:
```bash
k6 run k6/load-test.js
```
* **Pass Criteria:** Out of 500 simultaneous VUs targeting `Seat A1`, **exactly 1** gets `200 OK`, **499** get `409 Conflict`, and PostgreSQL contains **1 row** for `Seat A1`.
* Save the k6 summary screenshot (p95 latency, req/sec, 0% errors) for your GitHub README and resume.

### Phase 3: Production Deployment (Free-Tier Friendly)
1. **PostgreSQL:** Provision a managed database on **Neon** or **Supabase** and run `init.sql`.
2. **Redis:** Provision a free managed Redis instance on **Upstash** (select the **Mumbai** region for low latency in India).
3. **Backend (Node.js + Socket.io):** Deploy `/server` to **Render** (Web Service) or **Railway** (do *not* use serverless functions for the backend, as Socket.io requires a persistent server). Set all backend `.env` variables in the dashboard.
4. **Frontend (React):** Deploy `/client` to **Vercel**. Set `VITE_API_BASE_URL` and `VITE_SOCKET_URL` to your deployed Render/Railway backend URL.
5. **CORS & Healthcheck:** Update `CLIENT_URL` on the backend to your Vercel domain and add a `GET /health` endpoint to verify DB + Redis connectivity.