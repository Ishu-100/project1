from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from threading import Barrier
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.booking import Reservation, ReservationStatus
from app.models.event import EventStatus, Seat, SeatStatus
from app.models.user import User, UserRole
from app.schemas.event import EventUpdateRequest
from app.services.event_service import update_event
from app.services.reservation_service import create_reservation, expire_stale_reservations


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


def _create_event(client, admin_token: str, title: str = "Phase 3 Event") -> dict:
    res = client.post(
        "/api/events",
        json={
            "title": title,
            "description": "Test event",
            "venue": "Auditorium",
            "event_date": (datetime.now(UTC) + timedelta(days=5)).isoformat(),
            "seat_config": {
                "rows": 2,
                "seats_per_row": 3,
                "vip_rows": 1,
                "vip_price": "150.00",
                "standard_price": "80.00",
            },
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert res.status_code == 201
    return res.json()


def test_1_customer_reserves_available_seats(client, db_session):
    _create_user(db_session, "admin1@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust1@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin1@test.dev")
    cust_token = _login(client, "cust1@test.dev")

    ev = _create_event(client, admin_token)
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    selected_ids = [seats[0]["id"], seats[3]["id"]]

    res = client.post(
        f"/api/events/{ev['id']}/reservations",
        json={"seat_ids": selected_ids},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert res.status_code == 201
    data = res.json()
    assert data["status"] == "ACTIVE"
    assert data["total_amount"] == "230.00"
    assert 290 <= data["remaining_seconds"] <= 300
    assert all(s["status"] == "HELD" for s in data["seats"])


def test_2_cannot_reserve_booked_seat(client, db_session):
    _create_user(db_session, "admin2@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust2@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin2@test.dev")
    cust_token = _login(client, "cust2@test.dev")

    ev = _create_event(client, admin_token)
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    seat_obj = db_session.get(Seat, UUID(seats[0]["id"]))
    seat_obj.status = SeatStatus.BOOKED
    db_session.commit()

    res = client.post(
        f"/api/events/{ev['id']}/reservations",
        json={"seat_ids": [seats[0]["id"]]},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert res.status_code == 409


def test_3_cannot_reserve_held_seat(client, db_session):
    _create_user(db_session, "admin3@test.dev", UserRole.ADMIN)
    _create_user(db_session, "alice3@test.dev", UserRole.CUSTOMER)
    _create_user(db_session, "bob3@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin3@test.dev")
    alice_token = _login(client, "alice3@test.dev")
    bob_token = _login(client, "bob3@test.dev")

    ev = _create_event(client, admin_token)
    seats = client.get(f"/api/events/{ev['id']}/seats").json()

    assert (
        client.post(
            f"/api/events/{ev['id']}/reservations",
            json={"seat_ids": [seats[0]["id"]]},
            headers={"Authorization": f"Bearer {alice_token}"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/events/{ev['id']}/reservations",
            json={"seat_ids": [seats[0]["id"]]},
            headers={"Authorization": f"Bearer {bob_token}"},
        ).status_code
        == 409
    )


def test_4_cannot_reserve_seats_from_another_event(client, db_session):
    _create_user(db_session, "admin4@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust4@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin4@test.dev")
    cust_token = _login(client, "cust4@test.dev")

    ev1 = _create_event(client, admin_token, "Event 1")
    ev2 = _create_event(client, admin_token, "Event 2")
    ev1_seats = client.get(f"/api/events/{ev1['id']}/seats").json()
    ev2_seats = client.get(f"/api/events/{ev2['id']}/seats").json()

    res = client.post(
        f"/api/events/{ev1['id']}/reservations",
        json={"seat_ids": [ev1_seats[0]["id"], ev2_seats[0]["id"]]},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert res.status_code == 404


def test_5_duplicate_seat_ids_rejected(client, db_session):
    _create_user(db_session, "admin5@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust5@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin5@test.dev")
    cust_token = _login(client, "cust5@test.dev")

    ev = _create_event(client, admin_token)
    seats = client.get(f"/api/events/{ev['id']}/seats").json()

    res = client.post(
        f"/api/events/{ev['id']}/reservations",
        json={"seat_ids": [seats[0]["id"], seats[0]["id"]]},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert res.status_code == 422


def test_6_multiple_seats_reserved_atomically(client, db_session):
    _create_user(db_session, "admin6@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust6@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin6@test.dev")
    cust_token = _login(client, "cust6@test.dev")

    ev = _create_event(client, admin_token)
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    # Mark seat 1 as HELD; seat 0 is AVAILABLE
    seat1 = db_session.get(Seat, UUID(seats[1]["id"]))
    seat1.status = SeatStatus.HELD
    db_session.commit()

    # Requesting both seat 0 and seat 1 must fail atomically without holding seat 0
    res = client.post(
        f"/api/events/{ev['id']}/reservations",
        json={"seat_ids": [seats[0]["id"], seats[1]["id"]]},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert res.status_code == 409

    db_session.expire_all()
    assert db_session.get(Seat, UUID(seats[0]["id"])).status == SeatStatus.AVAILABLE
    assert len(db_session.scalars(select(Reservation)).all()) == 0


def test_7_concurrent_reservation_race_only_one_succeeds(client, db_session):
    _create_user(db_session, "admin7@test.dev", UserRole.ADMIN)
    alice = _create_user(db_session, "alice7@test.dev", UserRole.CUSTOMER)
    bob = _create_user(db_session, "bob7@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin7@test.dev")

    ev = _create_event(client, admin_token, "Hot Concert")
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    target_seat_id = UUID(seats[0]["id"])
    event_id = UUID(ev["id"])
    barrier = Barrier(2)

    def attempt_reserve(user_id: UUID):
        with SessionLocal() as thread_db:
            user_obj = thread_db.get(User, user_id)
            barrier.wait(timeout=5)
            try:
                create_reservation(thread_db, user_obj, event_id, [target_seat_id])
                return "SUCCESS"
            except HTTPException as exc:
                thread_db.rollback()
                return f"HTTP_{exc.status_code}"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(attempt_reserve, [alice.id, bob.id]))

    assert sorted(results) == ["HTTP_409", "SUCCESS"]


def test_8_expiry_releases_held_seats(client, db_session):
    _create_user(db_session, "admin8@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust8@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin8@test.dev")
    cust_token = _login(client, "cust8@test.dev")

    ev = _create_event(client, admin_token)
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    res = client.post(
        f"/api/events/{ev['id']}/reservations",
        json={"seat_ids": [seats[0]["id"]]},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    res_id = UUID(res.json()["id"])

    reservation = db_session.get(Reservation, res_id)
    reservation.expires_at = datetime.now(UTC) - timedelta(seconds=5)
    db_session.commit()

    with SessionLocal() as worker_db:
        assert expire_stale_reservations(worker_db) == 1

    db_session.expire_all()
    assert db_session.get(Reservation, res_id).status == ReservationStatus.EXPIRED
    assert db_session.get(Seat, UUID(seats[0]["id"])).status == SeatStatus.AVAILABLE


def test_9_expired_reservation_not_treated_as_active(client, db_session):
    _create_user(db_session, "admin9@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust9@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin9@test.dev")
    cust_token = _login(client, "cust9@test.dev")

    ev = _create_event(client, admin_token)
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    res = client.post(
        f"/api/events/{ev['id']}/reservations",
        json={"seat_ids": [seats[0]["id"]]},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    res_id = res.json()["id"]

    # Expire in DB without running worker yet
    reservation = db_session.get(Reservation, UUID(res_id))
    reservation.expires_at = datetime.now(UTC) - timedelta(seconds=5)
    db_session.commit()

    # Remaining seconds must be 0, and cancelling an expired reservation returns 410 Gone
    detail = client.get(
        f"/api/reservations/{res_id}",
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert detail.status_code == 200
    assert detail.json()["remaining_seconds"] == 0

    cancel_res = client.delete(
        f"/api/reservations/{res_id}",
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert cancel_res.status_code == 410


def test_10_customer_cannot_access_other_customer_reservation(client, db_session):
    _create_user(db_session, "admin10@test.dev", UserRole.ADMIN)
    _create_user(db_session, "alice10@test.dev", UserRole.CUSTOMER)
    _create_user(db_session, "bob10@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin10@test.dev")
    alice_token = _login(client, "alice10@test.dev")
    bob_token = _login(client, "bob10@test.dev")

    ev = _create_event(client, admin_token)
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    res_id = client.post(
        f"/api/events/{ev['id']}/reservations",
        json={"seat_ids": [seats[0]["id"]]},
        headers={"Authorization": f"Bearer {alice_token}"},
    ).json()["id"]

    assert (
        client.get(
            f"/api/reservations/{res_id}",
            headers={"Authorization": f"Bearer {bob_token}"},
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/reservations/{res_id}",
            headers={"Authorization": f"Bearer {bob_token}"},
        ).status_code
        == 403
    )
    bob_list = client.get(
        "/api/reservations",
        headers={"Authorization": f"Bearer {bob_token}"},
    ).json()
    assert bob_list == []


def test_11_customer_cancels_own_reservation(client, db_session):
    _create_user(db_session, "admin11@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust11@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin11@test.dev")
    cust_token = _login(client, "cust11@test.dev")

    ev = _create_event(client, admin_token)
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    res_id = client.post(
        f"/api/events/{ev['id']}/reservations",
        json={"seat_ids": [seats[0]["id"]]},
        headers={"Authorization": f"Bearer {cust_token}"},
    ).json()["id"]

    cancel_res = client.delete(
        f"/api/reservations/{res_id}",
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "CANCELLED"


def test_12_cancelled_reservation_releases_held_seats(client, db_session):
    _create_user(db_session, "admin12@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust12@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin12@test.dev")
    cust_token = _login(client, "cust12@test.dev")

    ev = _create_event(client, admin_token)
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    res_id = client.post(
        f"/api/events/{ev['id']}/reservations",
        json={"seat_ids": [seats[0]["id"], seats[1]["id"]]},
        headers={"Authorization": f"Bearer {cust_token}"},
    ).json()["id"]

    client.delete(
        f"/api/reservations/{res_id}",
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    updated_seats = client.get(f"/api/events/{ev['id']}/seats").json()
    assert updated_seats[0]["status"] == "AVAILABLE"
    assert updated_seats[1]["status"] == "AVAILABLE"


def test_13_booked_seats_never_released_by_expiry(client, db_session):
    _create_user(db_session, "admin13@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust13@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin13@test.dev")
    cust_token = _login(client, "cust13@test.dev")

    ev = _create_event(client, admin_token)
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    res_id = UUID(
        client.post(
            f"/api/events/{ev['id']}/reservations",
            json={"seat_ids": [seats[0]["id"], seats[1]["id"]]},
            headers={"Authorization": f"Bearer {cust_token}"},
        ).json()["id"]
    )

    reservation = db_session.get(Reservation, res_id)
    reservation.expires_at = datetime.now(UTC) - timedelta(seconds=10)
    seat_booked = db_session.get(Seat, UUID(seats[1]["id"]))
    seat_booked.status = SeatStatus.BOOKED
    db_session.commit()

    with SessionLocal() as worker_db:
        assert expire_stale_reservations(worker_db) == 1

    db_session.expire_all()
    assert db_session.get(Seat, UUID(seats[0]["id"])).status == SeatStatus.AVAILABLE
    assert db_session.get(Seat, UUID(seats[1]["id"])).status == SeatStatus.BOOKED


def test_14_event_cancellation_cannot_race_with_reservation(client, db_session):
    _create_user(db_session, "admin14@test.dev", UserRole.ADMIN)
    cust = _create_user(db_session, "cust14@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin14@test.dev")

    ev = _create_event(client, admin_token, "Cancel Race Event")
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    event_id = UUID(ev["id"])
    seat_id = UUID(seats[0]["id"])
    barrier = Barrier(2)

    def do_reserve():
        with SessionLocal() as thread_db:
            user_obj = thread_db.get(User, cust.id)
            barrier.wait(timeout=5)
            try:
                create_reservation(thread_db, user_obj, event_id, [seat_id])
                return "RESERVED"
            except HTTPException as exc:
                thread_db.rollback()
                return f"HTTP_{exc.status_code}"

    def do_cancel():
        with SessionLocal() as thread_db:
            barrier.wait(timeout=5)
            update_event(thread_db, event_id, EventUpdateRequest(status=EventStatus.CANCELLED))
            return "CANCELLED"

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(do_reserve)
        f2 = pool.submit(do_cancel)
        r1, r2 = f1.result(), f2.result()

    assert r2 == "CANCELLED"
    assert r1 in ("RESERVED", "HTTP_409")

    # Regardless of which committed first, no ACTIVE reservation or HELD seat may remain for the cancelled event
    db_session.expire_all()
    active_res = db_session.scalars(
        select(Reservation).where(
            Reservation.event_id == event_id,
            Reservation.status == ReservationStatus.ACTIVE,
        )
    ).all()
    assert active_res == []
    assert db_session.get(Seat, seat_id).status == SeatStatus.AVAILABLE


def test_15_price_snapshot_unchanged_after_seat_price_update(client, db_session):
    _create_user(db_session, "admin15@test.dev", UserRole.ADMIN)
    _create_user(db_session, "cust15@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin15@test.dev")
    cust_token = _login(client, "cust15@test.dev")

    ev = _create_event(client, admin_token)
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    vip_seat_id = seats[0]["id"]  # Initially 150.00

    res = client.post(
        f"/api/events/{ev['id']}/reservations",
        json={"seat_ids": [vip_seat_id]},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert res.status_code == 201
    res_id = res.json()["id"]
    assert res.json()["total_amount"] == "150.00"

    # Update underlying seat price in DB
    seat_obj = db_session.get(Seat, UUID(vip_seat_id))
    seat_obj.price = Decimal("250.00")
    db_session.commit()

    # Existing reservation must still reflect the 150.00 price snapshot
    fetched = client.get(
        f"/api/reservations/{res_id}",
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert fetched.status_code == 200
    assert fetched.json()["total_amount"] == "150.00"
    assert fetched.json()["seats"][0]["price"] == "150.00"
