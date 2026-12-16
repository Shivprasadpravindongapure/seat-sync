# SeatSync — Real-Time Multi-Mode Transit & Seat Allocation Engine

A high-concurrency, ConfirmTkt-inspired **Trains, Buses, Flights & Private Travels** booking platform built with the **PERN/MERN ecosystem (React 18 + Node.js + Express.js + Socket.io) powered by Supabase PostgreSQL (`SELECT ... FOR UPDATE`) and Upstash Redis 7 (Atomic Lua scripts, Sorted Set Waitlist, Keyspace Notifications `Ex`)**.

---

## Live Deployment
- **Live Frontend (Vercel):** https://seat-sync-shiv.vercel.app
- **Live Backend API & WebSockets (Render):** https://seat-sync-h8e7.onrender.com
- **Healthcheck:** https://seat-sync-h8e7.onrender.com/health

> **Status:** Actively deployed and continuously being optimized for ultra-low latency, faster real-time WebSocket sync, and high-throughput flash-sale efficiency.

---

## Tech Stack
| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 18 (Vite) + Tailwind CSS + Lucide Icons | ConfirmTkt-style category UI, dynamic seat/berth maps, Razorpay-style checkout |
| **Backend** | Node.js + Express.js + Socket.io | REST APIs, JWT auth, real-time seat & waitlist broadcasts |
| **Database** | PostgreSQL 16 (Supabase) | ACID transactions, `SELECT ... FOR UPDATE` row locks, relational integrity |
| **Cache & Locking** | Redis 7 (Upstash TLS) | Atomic Lua multi-leg holds, TTL auto-expiry (`Ex`), Sorted Set Waitlist, rate limiting |
| **Auth & Notifications** | Firebase Auth + Twilio SMS + Nodemailer (Gmail) | Google Sign-In, Mobile OTP, and HTML E-Ticket + Payment Slip email dispatch |
| **Load Testing** | k6 | 500–1,000+ concurrent VU race-condition & double-click verification |

---

## Core Functionality & Working Architecture

1. **Dedicated Transport Category Sections:**
   - **Trains (`TRAIN_3AC`):** 8-berth coach bays (`LB`, `MB`, `UB`, `SL`, `SU`)
   - **Buses (`SLEEPER_2_1` & `SEATER_2_2`):** Lower & Upper Deck sleeper berths + 2+2 seaters
   - **Flights (`FLIGHT_3_3`):** Cabin seat map (`A B C | D E F`)
   - **Travels (`SEATER_2_2`):** Intercity Force Urbania / SUV bookings
2. **Multi-Leg Segment Overlap & Seat Reuse:**
   - Bookings store `(travel_date, from_order, to_order)`. Two segments overlap iff `existing.from_order < requested.to_order AND existing.to_order > requested.from_order`, allowing the same seat to be reused across non-overlapping legs.
3. **Two-Layer Concurrency Control (0% Double-Bookings):**
   - **Layer 1 (Redis Atomic Lua):** `POST /api/seats/hold` atomically locks up to 6 seats across all requested legs (`EX 300`). Only 1 concurrent user wins (`200 OK`); all others get `409 Conflict`.
   - **Layer 2 (PostgreSQL ACID `FOR UPDATE`):** `POST /api/bookings/confirm` verifies Redis hold ownership, locks seat rows in PostgreSQL, verifies zero overlaps, generates a PNR (`SS-XXXXXX`), and releases the Redis hold.
   - **Double-Click Idempotency:** `Idempotency-Key` backed by Redis + PostgreSQL `UNIQUE(idempotency_key)` ensures rapid double-clicks never double-charge.
4. **Smart Split-Seat Finder & Live Tatkal Waitlist:**
   - When 0 direct seats are free on a multi-leg route, SeatSync recommends a same-vehicle seat switch across legs.
   - Users can join a **Redis Sorted Set Waitlist** and receive instant `waitlist_alert` Socket.io notifications when a hold expires or a ticket is cancelled.
5. **3-Step Checkout, Payment Slip & Gmail E-Ticket:**
   - Boarding & Dropping point radio selection, per-seat passenger details, Razorpay-style UPI QR / Card / NetBanking / Wallet checkout, printable **Official Payment Slip**, and Gmail E-Ticket delivery.
6. **My Tickets, Partner Portal & Admin Console:**
   - **`/tickets`:** Live PNR lookup, QR E-Ticket print, Gmail re-send, and 1-click Cancel & Refund.
   - **`/partner`:** Any user can list their own Bus, Train Coach, Flight, or Travels vehicle on a route.
   - **`/admin`:** Separate Admin Portal for managing routes, pickup/dropping points, fleet, Tatkal flags, and platform policies.
   - **Dev Lab (`/simulator` & `/audit`):** Built-in 25x/50x/100x concurrent request simulator and live PostgreSQL audit log.

---

## Local Setup & Concurrency Verification

```bash
# 1. Configure server/.env and client/.env from .env.example files
# 2. Migrate & seed PostgreSQL
cd server && npm install && npm run migrate

# 3. Start backend & frontend
cd server && npm run dev
cd client && npm install && npm run dev

# 4. Run k6 concurrency tests & verify 0 overlapping rows
k6 run k6/concurrent-hold-test.js
k6 run k6/double-click-payment-test.js
cd server && npm run verify-db
```
