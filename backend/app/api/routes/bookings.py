from uuid import UUID

from fastapi import APIRouter, Body, Depends, Header
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.booking import BookingConfirmRequest, BookingResponse
from app.services import booking_service

router = APIRouter(tags=["Bookings & Payments"])


@router.post(
    "/reservations/{reservation_id}/confirm",
    response_model=BookingResponse,
)
def confirm_reservation(
    reservation_id: UUID,
    payload: BookingConfirmRequest = Body(default_factory=BookingConfirmRequest),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookingResponse:
    """
    Simulate payment and confirm an active reservation atomically (owner only).
    Returns 402 if simulated payment fails (leaving reservation active for retry).
    """
    return booking_service.confirm_reservation(
        db=db,
        user=current_user,
        reservation_id=reservation_id,
        payload=payload,
        header_idempotency_key=idempotency_key,
    )


@router.get("/bookings", response_model=list[BookingResponse])
def list_my_bookings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BookingResponse]:
    """List confirmed bookings belonging to the currently authenticated user."""
    return booking_service.list_user_bookings(db=db, user=current_user)


@router.get("/bookings/{booking_id}", response_model=BookingResponse)
def get_booking(
    booking_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookingResponse:
    """Get details of a single booking (owner or ADMIN)."""
    return booking_service.get_booking_detail(
        db=db,
        user=current_user,
        booking_id=booking_id,
    )
