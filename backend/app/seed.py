"""Idempotent seed script for creating demo CUSTOMER/ADMIN accounts and sample events."""

import sys
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.event import Event
from app.models.user import User, UserRole
from app.schemas.event import EventCreateRequest, SeatGridConfig
from app.services.event_service import create_event_with_seats


def seed_demo_users(db: Session) -> list[str]:
    """Create demo admin and customer accounts if they do not already exist."""
    seed_specs = [
        (
            "ByteVox Admin",
            settings.SEED_ADMIN_EMAIL,
            settings.SEED_ADMIN_PASSWORD,
            UserRole.ADMIN,
        ),
        (
            "Alice Customer",
            settings.SEED_CUSTOMER1_EMAIL,
            settings.SEED_CUSTOMER1_PASSWORD,
            UserRole.CUSTOMER,
        ),
        (
            "Bob Customer",
            settings.SEED_CUSTOMER2_EMAIL,
            settings.SEED_CUSTOMER2_PASSWORD,
            UserRole.CUSTOMER,
        ),
    ]

    created_emails: list[str] = []
    for name, email, password, role in seed_specs:
        if not email or not password:
            continue
        normalized_email = email.strip().lower()
        existing = db.scalar(select(User).where(User.email == normalized_email))
        if existing is None:
            db.add(
                User(
                    name=name,
                    email=normalized_email,
                    password_hash=hash_password(password),
                    role=role,
                )
            )
            created_emails.append(normalized_email)

    db.commit()
    return created_emails


def seed_sample_events(db: Session) -> list[str]:
    """Create sample events with seats if no events exist yet."""
    existing_event = db.scalar(select(Event).limit(1))
    if existing_event is not None:
        return []

    now = datetime.now(UTC)
    samples = [
        EventCreateRequest(
            title="ByteVox Tech Summit 2027",
            description="Annual full-stack engineering conference with live architecture talks.",
            venue="Grand Auditorium, Bengaluru",
            event_date=now + timedelta(days=14),
            seat_config=SeatGridConfig(
                rows=4,
                seats_per_row=8,
                vip_rows=1,
                vip_price=Decimal("150.00"),
                standard_price=Decimal("75.00"),
            ),
        ),
        EventCreateRequest(
            title="Indie Synthwave Night",
            description="Live electronic concert featuring visual projections and surround sound.",
            venue="Skyline Arena, Mumbai",
            event_date=now + timedelta(days=21),
            seat_config=SeatGridConfig(
                rows=5,
                seats_per_row=6,
                vip_rows=2,
                vip_price=Decimal("120.00"),
                standard_price=Decimal("60.00"),
            ),
        ),
    ]

    created_titles: list[str] = []
    for sample in samples:
        ev = create_event_with_seats(db, sample)
        created_titles.append(ev.title)
    return created_titles


def main() -> int:
    with SessionLocal() as db:
        created_users = seed_demo_users(db)
        created_events = seed_sample_events(db)
        if created_users:
            print(f"Seeded demo accounts: {', '.join(created_users)}")
        else:
            print("Demo accounts already exist or seed env vars not set; nothing added.")
        if created_events:
            print(f"Seeded sample events: {', '.join(created_events)}")
        else:
            print("Events already exist; no sample events added.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
