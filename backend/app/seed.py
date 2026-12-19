"""Idempotent seed script for creating demo CUSTOMER and ADMIN accounts."""

import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.user import User, UserRole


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


def main() -> int:
    with SessionLocal() as db:
        created = seed_demo_users(db)
        if created:
            print(f"Seeded demo accounts: {', '.join(created)}")
        else:
            print("Demo accounts already exist or seed env vars not set; nothing added.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
