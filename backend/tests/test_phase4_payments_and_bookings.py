import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from threading import Barrier
from uuid import UUID

from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.booking import (
    Booking,
    BookingSeat,
    Payment,
    PaymentAttemptStatus,
    Reservation,
    ReservationStatus,
)
from app.models.event import Seat, SeatStatus
from app.models.user import User, UserRole
from app.schemas.booking import BookingConfirmRequest
from app.services.booking_service import confirm_reservation


def _create_user(db_session, email: str, role: UserRole) -> User:
    user = User(
        name=email.split("@")[0],
        email=email,
        password_hash=hash_password("pass12345"),
        role=role,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


def _login(client, email: str) -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": "pass12345"})
    assert res.status_code == 200
    return res.json()["access_token"]


def _create_event_and_reserve(client, admin_token: str, cust_token: str, seat_count: int = 2):
    ev = client.post(
        "/api/events",
        json={
            "title": "Phase 4 Concert",
            "description": "Booking & payment test",
            "venue": "Grand Hall",
            "event_date": (datetime.now(UTC) + timedelta(days=7)).isoformat(),
            "seat_config": {
                "rows": 2,
                "seats_per_row": 3,
                "vip_rows": 1,
                "vip_price": "150.00",
                "standard_price": "80.00",
            },
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    ).json()
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    selected_ids = [s["id"] for s in seats[:seat_count]]
    res = client.post(
        f"/api/events/{ev['id']}/reservations",
        json={"seat_ids": selected_ids},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert res.status_code == 201
    return ev, res.json()


def test_1_successful_simulated_payment(client, db_session):
    _create_user(db_session, "admin_p4_1@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust_p4_1@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_1@test.dev")
    cust_token = _login(client, "cust_p4_1@test.dev")

    _, res = _create_event_and_reserve(client, admin_token, cust_token, seat_count=2)
    confirm = client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": True},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert confirm.status_code == 200
    body = confirm.json()
    assert body["payment_status"] == "PAID"
    assert body["payment"]["status"] == "SUCCESS"
    assert body["payment"]["amount"] == "300.00"
    assert body["payment"]["transaction_reference"].startswith("PAY-")


def test_2_failed_simulated_payment(client, db_session):
    _create_user(db_session, "admin_p4_2@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust_p4_2@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_2@test.dev")
    cust_token = _login(client, "cust_p4_2@test.dev")

    ev, res = _create_event_and_reserve(client, admin_token, cust_token, seat_count=1)
    confirm = client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": False},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert confirm.status_code == 402

    # Reservation stays ACTIVE, seat stays HELD, FAILED payment recorded, no Booking created
    res_check = client.get(
        f"/api/reservations/{res['id']}",
        headers={"Authorization": f"Bearer {cust_token}"},
    ).json()
    assert res_check["status"] == "ACTIVE"
    assert res_check["seats"][0]["status"] == "HELD"
    assert len(db_session.scalars(select(Booking)).all()) == 0
    payments = db_session.scalars(select(Payment)).all()
    assert len(payments) == 1
    assert payments[0].status == PaymentAttemptStatus.FAILED


def test_3_payment_retry_after_failure(client, db_session):
    _create_user(db_session, "admin_p4_3@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust_p4_3@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_3@test.dev")
    cust_token = _login(client, "cust_p4_3@test.dev")

    _, res = _create_event_and_reserve(client, admin_token, cust_token, seat_count=1)

    # First attempt fails
    assert (
        client.post(
            f"/api/reservations/{res['id']}/confirm",
            json={"simulate_success": False},
            headers={"Authorization": f"Bearer {cust_token}"},
        ).status_code
        == 402
    )

    # Second attempt succeeds
    retry = client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": True},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert retry.status_code == 200
    assert retry.json()["booking_status"] == "CONFIRMED"

    payments = db_session.scalars(
        select(Payment).where(Payment.reservation_id == UUID(res["id"])).order_by(Payment.created_at.asc())
    ).all()
    assert [p.status for p in payments] == [PaymentAttemptStatus.FAILED, PaymentAttemptStatus.SUCCESS]


def test_4_successful_booking_creation(client, db_session):
    _create_user(db_session, "admin_p4_4@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust_p4_4@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_4@test.dev")
    cust_token = _login(client, "cust_p4_4@test.dev")

    ev, res = _create_event_and_reserve(client, admin_token, cust_token, seat_count=2)
    confirm = client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": True},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert confirm.status_code == 200
    booking = confirm.json()
    assert booking["booking_reference"].startswith("BVX-")
    assert booking["booking_status"] == "CONFIRMED"
    assert len(booking["seats"]) == 2

    # Reservation is CONFIRMED and seats are BOOKED
    res_check = client.get(
        f"/api/reservations/{res['id']}",
        headers={"Authorization": f"Bearer {cust_token}"},
    ).json()
    assert res_check["status"] == "CONFIRMED"
    assert all(s["status"] == "BOOKED" for s in res_check["seats"])


def test_5_duplicate_confirmation_requests(client, db_session):
    _create_user(db_session, "admin_p4_5@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust_p4_5@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_5@test.dev")
    cust_token = _login(client, "cust_p4_5@test.dev")

    _, res = _create_event_and_reserve(client, admin_token, cust_token, seat_count=1)
    headers = {"Authorization": f"Bearer {cust_token}", "Idempotency-Key": "idem-key-123"}

    first = client.post(f"/api/reservations/{res['id']}/confirm", json={"simulate_success": True}, headers=headers)
    second = client.post(f"/api/reservations/{res['id']}/confirm", json={"simulate_success": True}, headers=headers)
    third = client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": True},
        headers={"Authorization": f"Bearer {cust_token}"},
    )

    assert first.status_code == 200
    assert second.status_code == 200
    assert third.status_code == 200
    assert first.json()["id"] == second.json()["id"] == third.json()["id"]
    assert len(db_session.scalars(select(Booking)).all()) == 1
    assert len(db_session.scalars(select(Payment)).all()) == 1


def test_6_expired_reservation_confirmation_rejected(client, db_session):
    _create_user(db_session, "admin_p4_6@test.dev", UserRole.ADMIN)
    cust = _create_user(db_session, "cust_p4_6@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_6@test.dev")
    cust_token = _login(client, "cust_p4_6@test.dev")

    _, res = _create_event_and_reserve(client, admin_token, cust_token, seat_count=1)
    res_id = UUID(res["id"])

    # Set expires_at to 1.2s from now, hold row lock for 1.5s in another session, then confirm
    reservation = db_session.get(Reservation, res_id)
    reservation.expires_at = datetime.now(UTC) + timedelta(seconds=1.2)
    db_session.commit()

    def hold_lock_until_expired():
        with SessionLocal() as lock_db:
            lock_db.scalar(select(Reservation).where(Reservation.id == res_id).with_for_update())
            time.sleep(1.5)
            lock_db.commit()

    with ThreadPoolExecutor(max_workers=2) as pool:
        lock_future = pool.submit(hold_lock_until_expired)
        time.sleep(0.2)  # Ensure lock_future acquires lock first
        confirm_res = client.post(
            f"/api/reservations/{res['id']}/confirm",
            json={"simulate_success": True},
            headers={"Authorization": f"Bearer {cust_token}"},
        )
        lock_future.result()

    assert confirm_res.status_code == 410
    db_session.expire_all()
    assert db_session.get(Reservation, res_id).status == ReservationStatus.EXPIRED
    assert db_session.get(Seat, UUID(res["seats"][0]["id"])).status == SeatStatus.AVAILABLE


def test_7_cancelled_reservation_confirmation_rejected(client, db_session):
    _create_user(db_session, "admin_p4_7@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust_p4_7@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_7@test.dev")
    cust_token = _login(client, "cust_p4_7@test.dev")

    _, res = _create_event_and_reserve(client, admin_token, cust_token, seat_count=1)
    client.delete(
        f"/api/reservations/{res['id']}",
        headers={"Authorization": f"Bearer {cust_token}"},
    )

    confirm = client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": True},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert confirm.status_code == 409


def test_8_customer_cannot_confirm_another_customers_reservation(client, db_session):
    _create_user(db_session, "admin_p4_8@test.dev", UserRole.ADMIN)
    _create_user(db_session, "alice_p4_8@test.dev", UserRole.CUSTOMER)
    _create_user(db_session, "bob_p4_8@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_8@test.dev")
    alice_token = _login(client, "alice_p4_8@test.dev")
    bob_token = _login(client, "bob_p4_8@test.dev")

    _, res = _create_event_and_reserve(client, admin_token, alice_token, seat_count=1)
    confirm = client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": True},
        headers={"Authorization": f"Bearer {bob_token}"},
    )
    assert confirm.status_code == 403


def test_9_booking_history_ownership(client, db_session):
    _create_user(db_session, "admin_p4_9@test.dev", UserRole.ADMIN)
    _create_user(db_session, "alice_p4_9@test.dev", UserRole.CUSTOMER)
    _create_user(db_session, "bob_p4_9@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_9@test.dev")
    alice_token = _login(client, "alice_p4_9@test.dev")
    bob_token = _login(client, "bob_p4_9@test.dev")

    _, res = _create_event_and_reserve(client, admin_token, alice_token, seat_count=1)
    booking = client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": True},
        headers={"Authorization": f"Bearer {alice_token}"},
    ).json()

    alice_list = client.get("/api/bookings", headers={"Authorization": f"Bearer {alice_token}"}).json()
    bob_list = client.get("/api/bookings", headers={"Authorization": f"Bearer {bob_token}"}).json()
    assert len(alice_list) == 1
    assert alice_list[0]["id"] == booking["id"]
    assert bob_list == []

    # Bob cannot fetch Alice's booking by ID; Admin can
    assert (
        client.get(
            f"/api/bookings/{booking['id']}",
            headers={"Authorization": f"Bearer {bob_token}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/bookings/{booking['id']}",
            headers={"Authorization": f"Bearer {admin_token}"},
        ).status_code
        == 200
    )


def test_10_booking_price_matches_reservation_snapshot(client, db_session):
    _create_user(db_session, "admin_p4_10@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust_p4_10@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_10@test.dev")
    cust_token = _login(client, "cust_p4_10@test.dev")

    _, res = _create_event_and_reserve(client, admin_token, cust_token, seat_count=1)
    seat_id = UUID(res["seats"][0]["id"])

    # Update seat price in DB after reservation was created
    seat_obj = db_session.get(Seat, seat_id)
    seat_obj.price = Decimal("999.00")
    db_session.commit()

    booking = client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": True},
        headers={"Authorization": f"Bearer {cust_token}"},
    ).json()
    assert booking["total_amount"] == "150.00"
    assert booking["seats"][0]["price_at_booking"] == "150.00"


def test_11_concurrent_confirmation_cannot_create_duplicate_bookings(client, db_session):
    _create_user(db_session, "admin_p4_11@test.dev", UserRole.ADMIN)
    cust = _create_user(db_session, "cust_p4_11@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_11@test.dev")
    cust_token = _login(client, "cust_p4_11@test.dev")

    _, res = _create_event_and_reserve(client, admin_token, cust_token, seat_count=2)
    res_id = UUID(res["id"])
    barrier = Barrier(2)

    def attempt_confirm():
        with SessionLocal() as thread_db:
            user_obj = thread_db.get(User, cust.id)
            barrier.wait(timeout=5)
            b = confirm_reservation(
                thread_db,
                user_obj,
                res_id,
                BookingConfirmRequest(simulate_success=True),
            )
            return str(b.id)

    with ThreadPoolExecutor(max_workers=2) as pool:
        booking_ids = list(pool.map(lambda _: attempt_confirm(), range(2)))

    assert len(set(booking_ids)) == 1
    assert len(db_session.scalars(select(Booking)).all()) == 1
    assert len(db_session.scalars(select(Payment).where(Payment.status == PaymentAttemptStatus.SUCCESS)).all()) == 1


def test_12_failed_transactions_do_not_leave_partially_booked_seats(client, db_session):
    _create_user(db_session, "admin_p4_12@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust_p4_12@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_12@test.dev")
    cust_token = _login(client, "cust_p4_12@test.dev")

    ev, res = _create_event_and_reserve(client, admin_token, cust_token, seat_count=2)

    # Mismatched amount triggers validation failure before any seat is booked
    bad = client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": True, "amount": "1.00"},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert bad.status_code == 400

    # Neither seat is BOOKED; both remain HELD
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    assert seats[0]["status"] == "HELD"
    assert seats[1]["status"] == "HELD"
    assert len(db_session.scalars(select(BookingSeat)).all()) == 0


def test_13_payment_records_consistent_with_booking_status(client, db_session):
    _create_user(db_session, "admin_p4_13@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust_p4_13@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p4_13@test.dev")
    cust_token = _login(client, "cust_p4_13@test.dev")

    ev, res = _create_event_and_reserve(client, admin_token, cust_token, seat_count=2)

    # 1 failed attempt, 1 successful attempt
    client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": False},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    booking = client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": True},
        headers={"Authorization": f"Bearer {cust_token}"},
    ).json()

    payments = db_session.scalars(
        select(Payment).where(Payment.reservation_id == UUID(res["id"])).order_by(Payment.created_at.asc())
    ).all()
    assert len(payments) == 2
    assert payments[0].status == PaymentAttemptStatus.FAILED
    assert payments[0].booking_id is None
    assert payments[1].status == PaymentAttemptStatus.SUCCESS
    assert str(payments[1].booking_id) == booking["id"]
    assert payments[1].amount == Decimal(booking["total_amount"])

    # Admin stats reflect 1 confirmed booking and 300.00 revenue
    stats = client.get("/api/stats", headers={"Authorization": f"Bearer {admin_token}"}).json()
    assert stats["total_confirmed_bookings"] == 1
    assert stats["total_revenue"] == "300.00"
