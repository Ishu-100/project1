from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.core.database import get_db
from app.models.user import User
from app.schemas.booking import PaginatedAdminBookingsResponse
from app.services import booking_service

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/bookings", response_model=PaginatedAdminBookingsResponse)
def list_all_bookings(
    event_id: UUID | None = Query(None, description="Filter bookings by event ID"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedAdminBookingsResponse:
    """List bookings across all customers. Restricted to ADMIN."""
    return booking_service.list_admin_bookings(
        db=db,
        event_id=event_id,
        limit=limit,
        offset=offset,
    )
