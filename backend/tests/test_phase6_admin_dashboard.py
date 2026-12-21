from datetime import UTC, datetime, timedelta

from app.core.security import hash_password
from app.models.user import User, UserRole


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


def _create_event_and_book(client, admin_token: str, cust_token: str, title: str):
    ev = client.post(
        "/api/events",
        json={
            "title": title,
            "description": "Admin test event",
            "venue": "Main Arena",
            "event_date": (datetime.now(UTC) + timedelta(days=10)).isoformat(),
            "seat_config": {
                "rows": 2,
                "seats_per_row": 2,
                "vip_rows": 1,
                "vip_price": "150.00",
                "standard_price": "75.00",
            },
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    ).json()
    seats = client.get(f"/api/events/{ev['id']}/seats").json()
    res = client.post(
        f"/api/events/{ev['id']}/reservations",
        json={"seat_ids": [seats[0]["id"]]},
        headers={"Authorization": f"Bearer {cust_token}"},
    ).json()
    booking = client.post(
        f"/api/reservations/{res['id']}/confirm",
        json={"simulate_success": True},
        headers={"Authorization": f"Bearer {cust_token}"},
    ).json()
    return ev, booking


def test_admin_bookings_rejects_customer_and_unauthenticated(client, db_session):
    _create_user(db_session, "cust_adm@test.dev", UserRole.CUSTOMER)
    cust_token = _login(client, "cust_adm@test.dev")

    assert client.get("/api/admin/bookings").status_code == 401
    assert (
        client.get(
            "/api/admin/bookings",
            headers={"Authorization": f"Bearer {cust_token}"},
        ).status_code
        == 403
    )


def test_admin_bookings_lists_across_customers_and_filters_by_event(client, db_session):
    _create_user(db_session, "admin_p6@test.dev", UserRole.ADMIN)
    _create_user(db_session, "alice_p6@test.dev", UserRole.CUSTOMER)
    _create_user(db_session, "bob_p6@test.dev", UserRole.CUSTOMER)
    admin_token = _login(client, "admin_p6@test.dev")
    alice_token = _login(client, "alice_p6@test.dev")
    bob_token = _login(client, "bob_p6@test.dev")

    ev1, b1 = _create_event_and_book(client, admin_token, alice_token, "Event Alpha")
    ev2, b2 = _create_event_and_book(client, admin_token, bob_token, "Event Beta")

    # Admin sees both Alice's and Bob's bookings
    all_res = client.get(
        "/api/admin/bookings",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert all_res.status_code == 200
    data = all_res.json()
    assert data["total"] == 2
    assert len(data["items"]) == 2
    emails = {item["customer"]["email"] for item in data["items"]}
    assert emails == {"alice_p6@test.dev", "bob_p6@test.dev"}

    # Ensure sensitive fields are never exposed
    raw_text = all_res.text
    assert "password_hash" not in raw_text
    assert "pass12345" not in raw_text

    # Event filtering works
    filtered = client.get(
        f"/api/admin/bookings?event_id={ev1['id']}",
        headers={"Authorization": f"Bearer {admin_token}"},
    ).json()
    assert filtered["total"] == 1
    assert filtered["items"][0]["id"] == b1["id"]

    # Pagination works
    page = client.get(
        "/api/admin/bookings?limit=1&offset=1",
        headers={"Authorization": f"Bearer {admin_token}"},
    ).json()
    assert page["total"] == 2
    assert len(page["items"]) == 1

    # Existing GET /api/bookings remains strictly customer-scoped
    alice_own = client.get(
        "/api/bookings",
        headers={"Authorization": f"Bearer {alice_token}"},
    ).json()
    assert len(alice_own) == 1
    assert alice_own[0]["id"] == b1["id"]
