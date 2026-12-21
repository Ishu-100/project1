from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.event import EventStatus, SeatStatus


class SeatGridConfig(BaseModel):
    """Configuration for auto-generating an event's seat layout."""

    rows: int = Field(..., ge=1, le=26, description="Number of rows (A..Z)")
    seats_per_row: int = Field(..., ge=1, le=50, description="Seats per row")
    vip_rows: int = Field(0, ge=0, le=26, description="Number of front rows marked VIP")
    vip_price: Decimal = Field(Decimal("150.00"), gt=0)
    standard_price: Decimal = Field(Decimal("75.00"), gt=0)

    @model_validator(mode="after")
    def validate_vip_rows(self) -> "SeatGridConfig":
        if self.vip_rows > self.rows:
            raise ValueError("vip_rows cannot exceed total rows")
        return self


class EventCreateRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str | None = Field(None, max_length=2000)
    venue: str = Field(..., min_length=2, max_length=200)
    event_date: datetime
    seat_config: SeatGridConfig


class EventUpdateRequest(BaseModel):
    title: str | None = Field(None, min_length=3, max_length=200)
    description: str | None = Field(None, max_length=2000)
    venue: str | None = Field(None, min_length=2, max_length=200)
    event_date: datetime | None = None
    status: EventStatus | None = None


class SeatResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    event_id: UUID
    row_label: str
    seat_number: int
    tier: str
    price: Decimal
    status: SeatStatus


class SeatSummary(BaseModel):
    total_seats: int
    available_seats: int
    held_seats: int
    booked_seats: int


class EventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    description: str | None
    venue: str
    event_date: datetime
    status: EventStatus
    created_at: datetime
    updated_at: datetime
    seat_summary: SeatSummary


class EventStatsItem(BaseModel):
    event_id: UUID
    title: str
    status: EventStatus
    total_seats: int
    available_seats: int
    held_seats: int
    booked_seats: int
    occupancy_percent: float
    confirmed_bookings: int
    revenue: Decimal


class OverallStatsResponse(BaseModel):
    total_events: int
    active_events: int
    total_seats: int
    available_seats: int
    held_seats: int
    booked_seats: int
    total_confirmed_bookings: int
    total_revenue: Decimal
    events: list[EventStatsItem]
