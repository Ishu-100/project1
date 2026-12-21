import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.core.database import SessionLocal, engine
from app.main import app


@pytest.fixture()
def db_session():
    """Provide a clean DB session and truncate tables between tests."""
    with SessionLocal() as session:
        session.execute(
            text(
                "TRUNCATE TABLE payments, booking_seats, bookings, reservation_seats, "
                "reservations, seats, events, users RESTART IDENTITY CASCADE"
            )
        )
        session.commit()
        yield session


@pytest.fixture()
def client(db_session):
    """FastAPI TestClient backed by the cleaned PostgreSQL database."""
    with TestClient(app) as test_client:
        yield test_client
