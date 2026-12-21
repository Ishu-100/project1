from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.booking import ReservationStatus
from app.models.event import SeatStatus


class ReservationCreateRequest(BaseModel):
    seat_ids: list[UUID] = Field(..., min_length=1, max_length=20)

    @field_validator("seat_ids")
    @classmethod
    def reject_duplicate_seat_ids(cls, value: list[UUID]) -> list[UUID]:
        if len(set(value)) != len(value):
            raise ValueError("Duplicate seat IDs are not allowed in a reservation")
        return value


class ReservationSeatResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    row_label: str
    seat_number: int
    tier: str
    price: Decimal
    status: SeatStatus


class ReservationResponse(BaseModel):
    id: UUID
    user_id: UUID
    event_id: UUID
    status: ReservationStatus
    expires_at: datetime
    remaining_seconds: int
    created_at: datetime
    total_amount: Decimal
    seats: list[ReservationSeatResponse]
