from datetime import UTC, datetime, timedelta
from uuid import uuid4

from app.core.security import hash_password
from app.models.user import User, UserRole


def _create_user_and_token(client, db_session, email: str, role: UserRole) -> str:
    user = User(
        name=f"{role.value} User",
        email=email,
        password_hash=hash_password("pass12345"),
        role=role,
    )
    db_session.add(user)
    db_session.commit()

    res = client.post("/api/auth/login", json={"email": email, "password": "pass12345"})
    assert res.status_code == 200
    return res.json()["access_token"]


def _sample_event_payload(title: str = "Launch Concert"):
    return {
        "title": title,
        "description": "Live music event",
        "venue": "Main Hall",
        "event_date": (datetime.now(UTC) + timedelta(days=10)).isoformat(),
        "seat_config": {
            "rows": 3,
            "seats_per_row": 4,
            "vip_rows": 1,
            "vip_price": "150.00",
            "standard_price": "80.00",
        },
    }


def test_admin_create_event_generates_seats(client, db_session):
    admin_token = _create_user_and_token(client, db_session, "admin@test.dev", UserRole.ADMIN)

    res = client.post(
        "/api/events",
        json=_sample_event_payload(),
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert res.status_code == 201
    event = res.json()
    assert event["title"] == "Launch Concert"
    assert event["status"] == "ACTIVE"
    assert event["seat_summary"] == {
        "total_seats": 12,
        "available_seats": 12,
        "held_seats": 0,
        "booked_seats": 0,
    }

    seats_res = client.get(f"/api/events/{event['id']}/seats")
    assert seats_res.status_code == 200
    seats = seats_res.json()
    assert len(seats) == 12
    vip_seats = [s for s in seats if s["row_label"] == "A"]
    std_seats = [s for s in seats if s["row_label"] in ("B", "C")]
    assert len(vip_seats) == 4
    assert all(s["tier"] == "VIP" and s["price"] == "150.00" for s in vip_seats)
    assert len(std_seats) == 8
    assert all(s["tier"] == "STANDARD" and s["price"] == "80.00" for s in std_seats)
    assert all(s["status"] == "AVAILABLE" for s in seats)


def test_customer_cannot_create_update_or_view_stats(client, db_session):
    admin_token = _create_user_and_token(client, db_session, "admin2@test.dev", UserRole.ADMIN)
    cust_token = _create_user_and_token(client, db_session, "cust2@test.dev", UserRole.CUSTOMER)

    # Unauthenticated rejected
    assert client.post("/api/events", json=_sample_event_payload()).status_code == 401
    assert client.get("/api/stats").status_code == 401

    # Customer rejected with 403
    assert (
        client.post(
            "/api/events",
            json=_sample_event_payload(),
            headers={"Authorization": f"Bearer {cust_token}"},
        ).status_code
        == 403
    )
    assert (
        client.get("/api/stats", headers={"Authorization": f"Bearer {cust_token}"}).status_code
        == 403
    )

    # Create as admin, then verify customer cannot patch it
    ev_id = client.post(
        "/api/events",
        json=_sample_event_payload(),
        headers={"Authorization": f"Bearer {admin_token}"},
    ).json()["id"]
    assert (
        client.patch(
            f"/api/events/{ev_id}",
            json={"title": "Hacked Title"},
            headers={"Authorization": f"Bearer {cust_token}"},
        ).status_code
        == 403
    )


def test_public_event_listing_detail_and_isolation(client, db_session):
    admin_token = _create_user_and_token(client, db_session, "admin3@test.dev", UserRole.ADMIN)
    ev1 = client.post(
        "/api/events",
        json=_sample_event_payload("Event One"),
        headers={"Authorization": f"Bearer {admin_token}"},
    ).json()
    ev2 = client.post(
        "/api/events",
        json=_sample_event_payload("Event Two"),
        headers={"Authorization": f"Bearer {admin_token}"},
    ).json()

    list_res = client.get("/api/events")
    assert list_res.status_code == 200
    assert len(list_res.json()) == 2

    detail_res = client.get(f"/api/events/{ev1['id']}")
    assert detail_res.status_code == 200
    assert detail_res.json()["title"] == "Event One"

    seats1 = {s["id"] for s in client.get(f"/api/events/{ev1['id']}/seats").json()}
    seats2 = {s["id"] for s in client.get(f"/api/events/{ev2['id']}/seats").json()}
    assert seats1.isdisjoint(seats2)

    assert client.get(f"/api/events/{uuid4()}").status_code == 404


def test_admin_update_and_cancel_event_and_stats(client, db_session):
    admin_token = _create_user_and_token(client, db_session, "admin4@test.dev", UserRole.ADMIN)
    ev = client.post(
        "/api/events",
        json=_sample_event_payload("Tech Talk"),
        headers={"Authorization": f"Bearer {admin_token}"},
    ).json()

    # Cancel event
    patch_res = client.patch(
        f"/api/events/{ev['id']}",
        json={"status": "CANCELLED", "venue": "New Venue"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "CANCELLED"
    assert patch_res.json()["venue"] == "New Venue"

    # Default public listing excludes cancelled events
    assert len(client.get("/api/events").json()) == 0
    assert len(client.get("/api/events?include_cancelled=true").json()) == 1

    # Admin stats reflect event & seat counts
    stats_res = client.get("/api/stats", headers={"Authorization": f"Bearer {admin_token}"})
    assert stats_res.status_code == 200
    stats = stats_res.json()
    assert stats["total_events"] == 1
    assert stats["active_events"] == 0
    assert stats["total_seats"] == 12
    assert stats["available_seats"] == 12
    assert stats["total_confirmed_bookings"] == 0
    assert stats["total_revenue"] == "0.00"
