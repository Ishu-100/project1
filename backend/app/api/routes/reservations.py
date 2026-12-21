from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.reservation import ReservationCreateRequest, ReservationResponse
from app.services import reservation_service

router = APIRouter(tags=["Reservations"])


@router.post(
    "/events/{event_id}/reservations",
    response_model=ReservationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_reservation(
    event_id: UUID,
    payload: ReservationCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReservationResponse:
    """Temporarily hold one or more available seats for 5 minutes."""
    return reservation_service.create_reservation(
        db=db,
        user=current_user,
        event_id=event_id,
        seat_ids=payload.seat_ids,
    )


@router.get("/reservations", response_model=list[ReservationResponse])
def list_my_reservations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ReservationResponse]:
    """List reservations belonging to the currently authenticated customer."""
    return reservation_service.list_user_reservations(db=db, user=current_user)


@router.get("/reservations/{reservation_id}", response_model=ReservationResponse)
def get_reservation(
    reservation_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReservationResponse:
    """Get reservation details and remaining hold time (owner only)."""
    return reservation_service.get_reservation_detail(
        db=db,
        user=current_user,
        reservation_id=reservation_id,
    )


@router.delete("/reservations/{reservation_id}", response_model=ReservationResponse)
def cancel_reservation(
    reservation_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReservationResponse:
    """Cancel an active reservation and release HELD seats (owner only)."""
    return reservation_service.cancel_reservation(
        db=db,
        user=current_user,
        reservation_id=reservation_id,
    )
