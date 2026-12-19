from sqlalchemy import select

from app.core.security import hash_password, verify_password
from app.models.user import User, UserRole
from app.seed import seed_demo_users


def test_health_check(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "database": "connected"}


def test_password_hashing():
    hashed = hash_password("super-secret-123")
    assert hashed != "super-secret-123"
    assert verify_password("super-secret-123", hashed) is True
    assert verify_password("wrong-password", hashed) is False


def test_public_register_always_creates_customer(client):
    res = client.post(
        "/api/auth/register",
        json={
            "name": "Jane Doe",
            "email": "jane@example.com",
            "password": "password123",
            "role": "ADMIN",  # Should be ignored; never allowed on public registration
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["email"] == "jane@example.com"
    assert data["role"] == "CUSTOMER"


def test_duplicate_register_rejected(client):
    payload = {"name": "Jane", "email": "dup@example.com", "password": "password123"}
    assert client.post("/api/auth/register", json=payload).status_code == 201
    assert client.post("/api/auth/register", json=payload).status_code == 409


def test_login_and_me(client):
    client.post(
        "/api/auth/register",
        json={"name": "Sam", "email": "sam@example.com", "password": "password123"},
    )
    login_res = client.post(
        "/api/auth/login",
        json={"email": "sam@example.com", "password": "password123"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]

    me_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "sam@example.com"
    assert me_res.json()["role"] == "CUSTOMER"


def test_admin_users_endpoint_protected(client, db_session):
    # Create customer & admin directly
    customer = User(
        name="Cust",
        email="cust@example.com",
        password_hash=hash_password("custpass123"),
        role=UserRole.CUSTOMER,
    )
    admin = User(
        name="Admin",
        email="admin@example.com",
        password_hash=hash_password("adminpass123"),
        role=UserRole.ADMIN,
    )
    db_session.add_all([customer, admin])
    db_session.commit()

    # Customer cannot list users
    cust_token = client.post(
        "/api/auth/login",
        json={"email": "cust@example.com", "password": "custpass123"},
    ).json()["access_token"]
    assert (
        client.get("/api/users", headers={"Authorization": f"Bearer {cust_token}"}).status_code
        == 403
    )

    # Admin can list users
    admin_token = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": "adminpass123"},
    ).json()["access_token"]
    res = client.get("/api/users", headers={"Authorization": f"Bearer {admin_token}"})
    assert res.status_code == 200
    assert len(res.json()) == 2


def test_seed_demo_users_is_idempotent(db_session):
    created_first = seed_demo_users(db_session)
    assert len(created_first) == 3

    created_second = seed_demo_users(db_session)
    assert created_second == []

    users = db_session.scalars(select(User)).all()
    assert len(users) == 3
    roles = sorted(u.role.value for u in users)
    assert roles == ["ADMIN", "CUSTOMER", "CUSTOMER"]
