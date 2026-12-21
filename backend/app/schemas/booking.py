from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.booking import BookingStatus, PaymentAttemptStatus, PaymentStatus
from app.models.event import EventStatus


class BookingConfirmRequest(BaseModel):
    simulate_success: bool = True
    amount: Decimal | None = Field(None, gt=0)
    idempotency_key: str | None = Field(None, min_length=1, max_length=120)


class BookingSeatResponse(BaseModel):
    seat_id: UUID
    row_label: str
    seat_number: int
    tier: str
    price_at_booking: Decimal


class BookingEventSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    venue: str
    event_date: datetime
    status: EventStatus


class PaymentSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    transaction_reference: str
    amount: Decimal
    status: PaymentAttemptStatus
    failure_reason: str | None
    created_at: datetime


class BookingResponse(BaseModel):
    id: UUID
    booking_reference: str
    reservation_id: UUID
    user_id: UUID
    event_id: UUID
    event: BookingEventSummary
    total_amount: Decimal
    payment_status: PaymentStatus
    booking_status: BookingStatus
    created_at: datetime
    seats: list[BookingSeatResponse]
    payment: PaymentSummary | None = None


class AdminBookingCustomerSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    email: str


class AdminBookingResponse(BookingResponse):
    customer: AdminBookingCustomerSummary


class PaginatedAdminBookingsResponse(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[AdminBookingResponse]
