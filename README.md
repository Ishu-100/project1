# ByteVox Event Ticket Booking & Seat Reservation System

A full-stack event ticket booking and seat reservation platform built with **FastAPI**, **PostgreSQL**, **SQLAlchemy 2.0**, **Alembic**, and **React + Vite + Tailwind CSS**.

---

## Setup Instructions (Backend)

1. **Create and activate virtual environment**
   ```bash
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
2. **Configure environment variables**
   ```bash
   cp .env.example .env
   # Update DATABASE_URL, JWT_SECRET_KEY, and seed credentials in .env
   ```
3. **Run database migrations & seed demo data**
   ```bash
   alembic upgrade head
   python -m app.seed
   ```
4. **Start the API server**
   ```bash
   uvicorn app.main:app --reload
   ```
   Swagger UI is available at `http://localhost:8000/docs`.
5. **Run tests**
   ```bash
   pytest -v
   ```

---

## Reservation Lifecycle & Seat Status Transitions

```text
Seat States:
  AVAILABLE ──(POST /events/{id}/reservations)──► HELD
  HELD      ──(DELETE /reservations/{id})────────► AVAILABLE
  HELD      ──(Expiry Worker / Timeout)──────────► AVAILABLE
  HELD      ──(Event Cancelled)──────────────────► AVAILABLE
  HELD      ──(Payment Confirmed - Phase 4)──────► BOOKED

Reservation States:
  ACTIVE ──► CANCELLED  (customer cancels or event cancelled)
  ACTIVE ──► EXPIRED    (expires_at <= clock_timestamp())
  ACTIVE ──► CONFIRMED  (payment confirmed - Phase 4)
```

---

## Transaction & Locking Strategy

To prevent double-booking and race conditions under concurrent requests:
1. **Consistent Lock Ordering (`Event` → `Reservation` → `Seat`)**:
   - Both `create_reservation` and `update_event` (when cancelling an event) acquire a row-level `SELECT ... FOR UPDATE` lock on the `Event` row **first**, then lock `Reservation` / `Seat` rows in deterministic `ORDER BY id ASC` order. This prevents deadlocks and ensures an event cannot be cancelled mid-reservation or reserved after cancellation.
2. **Atomic All-or-Nothing Seat Holds**:
   - `create_reservation` locks all requested `Seat` rows with `SELECT ... FOR UPDATE`, verifies all belong to the target event and have `status == AVAILABLE`, snapshots each seat's current price into `reservation_seats.price_at_reservation`, and marks them `HELD` in one transaction. If any seat is `HELD` or `BOOKED`, the transaction aborts with `409 Conflict` and no partial hold is created.
3. **Authoritative Database Clock (`clock_timestamp()`)**:
   - Final expiry checks use PostgreSQL's `clock_timestamp()` (real-time wall clock) *after* acquiring row locks, rather than `NOW()` (transaction start time).

---

## Expiry Worker Behavior

- A single controlled background worker (`app/tasks/expiry_worker.py`) is started and cleanly stopped using FastAPI's `lifespan`.
- Every `EXPIRY_SWEEPER_INTERVAL_SECONDS` (default `15s`), it runs a transaction that:
  1. Selects expired `ACTIVE` reservations using `SELECT ... FOR UPDATE SKIP LOCKED` so concurrent workers cannot process the same reservation twice.
  2. Locks the associated `Seat` rows in sorted `id` order.
  3. Rechecks `status == ACTIVE` and `expires_at <= clock_timestamp()` after acquiring locks.
  4. Marks the reservation `EXPIRED` and resets **only** `HELD` seats back to `AVAILABLE` (never touching `BOOKED` seats).

---

## Phase 3 API Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/events/{event_id}/reservations` | Bearer JWT | Temporarily hold 1+ seats for 5 minutes |
| `GET` | `/api/reservations` | Bearer JWT | List current customer's reservations |
| `GET` | `/api/reservations/{reservation_id}` | Bearer JWT (Owner) | Get reservation details & remaining seconds |
| `DELETE` | `/api/reservations/{reservation_id}` | Bearer JWT (Owner) | Cancel active reservation & release seats |

### Example Request & Response

**Request (`POST /api/events/{event_id}/reservations`)**
```json
{
  "seat_ids": [
    "9a7f3a1c-4e1a-4b7b-9d2a-1234567890ab"
  ]
}
```

**Response (`201 Created`)**
```json
{
  "id": "c1f2e3d4-1111-2222-3333-444455556666",
  "user_id": "a1b2c3d4-0000-0000-0000-000000000001",
  "event_id": "e1f2a3b4-0000-0000-0000-000000000002",
  "status": "ACTIVE",
  "expires_at": "2026-12-22T02:05:00+00:00",
  "remaining_seconds": 299,
  "created_at": "2026-12-22T02:00:00+00:00",
  "total_amount": "150.00",
  "seats": [
    {
      "id": "9a7f3a1c-4e1a-4b7b-9d2a-1234567890ab",
      "row_label": "A",
      "seat_number": 1,
      "tier": "VIP",
      "price": "150.00",
      "status": "HELD"
    }
  ]
}
```

**Conflict Response (`409 Conflict`)**
```json
{
  "detail": "Selected seats are no longer available: A1"
}
```

---

## Phase 4: Simulated Payment & Booking Confirmation

### Payment Simulation Flow & Status Definitions
- **No Real Gateway / No Sensitive Card Storage**: Payment is simulated via `simulate_success` (`true` | `false`). No card numbers, CVVs, or credentials are ever stored.
- **Payment Attempt Statuses (`payments.status`)**:
  - `SUCCESS`: Payment succeeded; atomically linked to the created `Booking`.
  - `FAILED`: Payment declined; recorded for audit while leaving the `ACTIVE` reservation and `HELD` seats intact until `expires_at` so the customer can retry.
- **Booking Statuses (`bookings.payment_status` / `booking_status`)**:
  - `PAID` / `CONFIRMED`: Reservation converted to a permanent booking (`BVX-YYYYMMDD-XXXXXXXX`).

### Booking Confirmation Lifecycle (`POST /api/reservations/{reservation_id}/confirm`)
1. Validates ownership (`reservation.user_id == current_user.id`) and optional `Idempotency-Key`.
2. Acquires row locks in consistent order (`Event` → `Reservation` → `Seat`).
3. Rechecks `reservation.status == ACTIVE` and `reservation.expires_at > clock_timestamp()` after locking.
4. Validates optional client `amount` against the reservation's stored `price_at_reservation` snapshot total.
5. On `simulate_success=false`: commits a `FAILED` payment attempt and returns `402 Payment Required` (reservation remains `ACTIVE`).
6. On `simulate_success=true`: atomically creates `Booking`, creates `BookingSeat` snapshots, marks seats `BOOKED`, marks reservation `CONFIRMED`, and records a `SUCCESS` `Payment`.

### Idempotency & Concurrency Guarantees
- **Database Constraints**:
  - `bookings.reservation_id` (`UNIQUE`): At most one booking per reservation.
  - `bookings.idempotency_key` (`UNIQUE`): Safe client retries.
  - `booking_seats.seat_id` (`UNIQUE`): A seat can never appear in two bookings.
  - `uq_payments_one_success_per_reservation` (PostgreSQL partial unique index `WHERE status = 'SUCCESS'`): At most one successful payment per reservation.

### Phase 4 API Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/reservations/{reservation_id}/confirm` | Bearer JWT (Owner) | Simulate payment & confirm booking atomically |
| `GET` | `/api/bookings` | Bearer JWT | List current customer's booking history |
| `GET` | `/api/bookings/{booking_id}` | Bearer JWT (Owner / `ADMIN`) | Get single booking receipt |

**Example Confirmation Response (`200 OK`)**
```json
{
  "id": "b1a2c3d4-0000-0000-0000-000000000010",
  "booking_reference": "BVX-20261222-A1B2C3D4",
  "reservation_id": "c1f2e3d4-1111-2222-3333-444455556666",
  "user_id": "a1b2c3d4-0000-0000-0000-000000000001",
  "event_id": "e1f2a3b4-0000-0000-0000-000000000002",
  "event": {
    "id": "e1f2a3b4-0000-0000-0000-000000000002",
    "title": "ByteVox Tech Summit 2027",
    "venue": "Grand Auditorium, Bengaluru",
    "event_date": "2027-01-05T10:00:00+00:00",
    "status": "ACTIVE"
  },
  "total_amount": "150.00",
  "payment_status": "PAID",
  "booking_status": "CONFIRMED",
  "created_at": "2026-12-22T02:01:00+00:00",
  "seats": [
    {
      "seat_id": "9a7f3a1c-4e1a-4b7b-9d2a-1234567890ab",
      "row_label": "A",
      "seat_number": 1,
      "tier": "VIP",
      "price_at_booking": "150.00"
    }
  ],
  "payment": {
    "id": "p1a2b3c4-0000-0000-0000-000000000020",
    "transaction_reference": "PAY-20261222-11223344",
    "amount": "150.00",
    "status": "SUCCESS",
    "failure_reason": null,
    "created_at": "2026-12-22T02:01:00+00:00"
  }
}
```
