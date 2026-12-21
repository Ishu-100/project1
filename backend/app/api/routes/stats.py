from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.core.database import get_db
from app.models.user import User
from app.schemas.event import OverallStatsResponse
from app.services import event_service

router = APIRouter(prefix="/stats", tags=["Admin Statistics"])


@router.get("", response_model=OverallStatsResponse)
def get_stats(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> OverallStatsResponse:
    """Return overall and per-event booking & revenue statistics. Restricted to ADMIN."""
    return event_service.get_booking_stats(db)
