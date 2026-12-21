from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.core.database import get_db
from app.models.user import User
from app.schemas.event import (
    EventCreateRequest,
    EventResponse,
    EventUpdateRequest,
    SeatResponse,
)
from app.services import event_service

router = APIRouter(prefix="/events", tags=["Events"])


@router.get("", response_model=list[EventResponse])
def list_events(
    include_cancelled: bool = Query(
        False, description="Set true to include cancelled events"
    ),
    db: Session = Depends(get_db),
) -> list[EventResponse]:
    """List upcoming events with seat availability summaries."""
    return event_service.list_events(db, include_cancelled=include_cancelled)


@router.get("/{event_id}", response_model=EventResponse)
def get_event(
    event_id: UUID,
    db: Session = Depends(get_db),
) -> EventResponse:
    """Get full details and seat availability summary for a single event."""
    return event_service.get_event_detail(db, event_id)


@router.get("/{event_id}/seats", response_model=list[SeatResponse])
def get_event_seats(
    event_id: UUID,
    db: Session = Depends(get_db),
) -> list[SeatResponse]:
    """Get the full seat layout and current status for an event."""
    return event_service.get_event_seats(db, event_id)


@router.post(
    "",
    response_model=EventResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_event(
    payload: EventCreateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> EventResponse:
    """Create a new event and auto-generate its seat grid. Restricted to ADMIN."""
    return event_service.create_event_with_seats(db, payload)


@router.patch("/{event_id}", response_model=EventResponse)
def update_event(
    event_id: UUID,
    payload: EventUpdateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> EventResponse:
    """Update event details or cancel an event. Restricted to ADMIN."""
    return event_service.update_event(db, event_id, payload)
