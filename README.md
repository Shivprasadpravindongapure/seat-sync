# SeatSync — Real-Time Multi-Mode Transit & Seat Allocation Engine

A ConfirmTkt-style, high-concurrency **Trains, Buses, Flights & Private Travels** booking platform built with **Node.js, Express, Socket.io, PostgreSQL 16 (`SELECT ... FOR UPDATE`), Redis 7 (Atomic Lua scripts + Sorted Set Waitlist + Keyspace Notifications `Ex`), React 18 (Vite), and Tailwind CSS**.

---

## Core Architecture & Features
- **Multi-Mode Transport & Dynamic Inner Layouts:**
  - **Trains (`TRAIN_3AC`):** 8-berth bays (`LB`, `MB`, `UB`, `SL`, `SU`)
  - **Sleeper Buses (`SLEEPER_2_1`):** Lower & Upper Deck (`2+1`) berths
  - **Flights (`FLIGHT_3_3`):** Cabin layout (`A B C | D E F`)
  - **Seaters & Private Travels (`SEATER_2_2`):** `2+2` coach layout
- **Multi-Leg Segment Math:** Bookings store `(travel_date, from_order, to_order)`. Two segments overlap iff `existing.from_order < requested.to_order AND existing.to_order > requested.from_order`, enabling seat reuse across non-overlapping legs.
- **Two-Layer Concurrency Control:**
  1. **Redis Atomic Lua Hold:** `POST /api/seats/hold` atomically locks up to 6 seats across all requested legs (`EX 300`). Only 1 concurrent request wins (`200 OK`); all others receive `409 Conflict`.
  2. **PostgreSQL ACID Transaction:** `POST /api/bookings/confirm` verifies Redis hold ownership, locks seat rows with `SELECT ... FOR UPDATE`, re-verifies zero overlaps, inserts the booking with a ConfirmTkt-style **PNR (`SS-XXXXXX`)**, and releases the Redis hold.
- **Smart Split-Seat Combo Finder:** When 0 direct seats are free on a multi-leg trip, SeatSync automatically recommends a same-vehicle seat switch across legs.
- **Live Tatkal Waitlist (`Redis Sorted Sets`):** Join the FIFO waitlist when a vehicle is full and receive instant `waitlist_alert` Socket.io notifications when a hold expires or a ticket is cancelled.
- **My Tickets, PNR Lookup, QR E-Ticket & Instant Refund (`/tickets`):** Lookup any PNR, print/save QR e-tickets, or cancel for an instant refund.
- **Partner / Fleet Onboarding (`/partner`):** Any user can list their own Bus, Train Coach, Flight, or Private Travels vehicle on a route.
- **Admin Console (`/admin/login` → `/admin`):** Separate admin portal to manage routes, boarding/dropping points, fleet, Tatkal flags, and platform fees/policies.
- **Razorpay-Style Checkout:** Interactive UPI QR, Card, NetBanking, and Wallet gateway with Base Fare + Convenience Fee + GST and `Idempotency-Key` double-click protection.

---

## Setup & Running Locally

### 1. Configure Environment Variables
- `server/.env.example` → `server/.env`
- `client/.env.example` → `client/.env`

### 2. Initialize PostgreSQL Schema & Seed Data
```bash
cd server
npm install
npm run migrate
```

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

## Concurrency & Integrity Verification
Run k6 load tests (in `NODE_ENV=development`) and verify zero overlapping bookings:
```bash
k6 run k6/concurrent-hold-test.js
k6 run k6/double-click-payment-test.js
cd server && npm run verify-db
```
