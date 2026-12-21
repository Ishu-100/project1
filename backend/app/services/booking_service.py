import uuid
from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.booking import (
    Booking,
    BookingSeat,
    BookingStatus,
    Payment,
    PaymentAttemptStatus,
    PaymentStatus,
    Reservation,
    ReservationSeat,
    ReservationStatus,
)
from app.models.event import Event, EventStatus, Seat, SeatStatus
from app.models.user import User, UserRole
from app.schemas.booking import (
    AdminBookingCustomerSummary,
    AdminBookingResponse,
    BookingConfirmRequest,
    BookingEventSummary,
    BookingResponse,
    BookingSeatResponse,
    PaginatedAdminBookingsResponse,
    PaymentSummary,
)


def _get_db_clock(db: Session) -> datetime:
    """Fetch authoritative PostgreSQL wall-clock time via clock_timestamp()."""
    return db.execute(select(func.clock_timestamp())).scalar_one()


def _generate_ref(prefix: str) -> str:
    date_part = datetime.now(UTC).strftime("%Y%m%d")
    random_part = uuid.uuid4().hex[:8].upper()
    return f"{prefix}-{date_part}-{random_part}"


def _build_booking_response(db: Session, booking: Booking) -> BookingResponse:
    event = db.get(Event, booking.event_id)
    seat_rows = db.execute(
        select(BookingSeat, Seat)
        .join(Seat, Seat.id == BookingSeat.seat_id)
        .where(BookingSeat.booking_id == booking.id)
        .order_by(Seat.row_label.asc(), Seat.seat_number.asc())
    ).all()

    payment = db.scalar(
        select(Payment).where(
            Payment.booking_id == booking.id,
            Payment.status == PaymentAttemptStatus.SUCCESS,
        )
    )

    return BookingResponse(
        id=booking.id,
        booking_reference=booking.booking_reference,
        reservation_id=booking.reservation_id,
        user_id=booking.user_id,
        event_id=booking.event_id,
        event=BookingEventSummary.model_validate(event),
        total_amount=booking.total_amount,
        payment_status=booking.payment_status,
        booking_status=booking.booking_status,
        created_at=booking.created_at,
        seats=[
            BookingSeatResponse(
                seat_id=seat.id,
                row_label=seat.row_label,
                seat_number=seat.seat_number,
                tier=seat.tier,
                price_at_booking=bs.price_at_booking,
            )
            for bs, seat in seat_rows
        ],
        payment=PaymentSummary.model_validate(payment) if payment else None,
    )


def confirm_reservation(
    db: Session,
    user: User,
    reservation_id: UUID,
    payload: BookingConfirmRequest,
    header_idempotency_key: str | None = None,
) -> BookingResponse:
    """
    Confirm an active reservation after simulated payment.
    Uses consistent lock ordering (Event -> Reservation -> Seat) and
    PostgreSQL clock_timestamp() after acquiring locks.
    """
    idempotency_key = (
        header_idempotency_key.strip()
        if header_idempotency_key and header_idempotency_key.strip()
        else payload.idempotency_key
    )

    # Fast-path idempotency check
    if idempotency_key:
        existing_by_key = db.scalar(
            select(Booking).where(Booking.idempotency_key == idempotency_key)
        )
        if existing_by_key is not None:
            if existing_by_key.user_id != user.id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Idempotency key already used for another booking",
                )
            return _build_booking_response(db, existing_by_key)

    # Read reservation metadata to locate event_id and verify ownership before locking
    meta = db.execute(
        select(Reservation.event_id, Reservation.user_id).where(
            Reservation.id == reservation_id
        )
    ).one_or_none()
    if meta is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reservation not found",
        )
    res_event_id, res_user_id = meta
    if res_user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the reservation owner can confirm this reservation",
        )

    # Acquire locks in consistent global order: Event -> Reservation -> Seat
    event = db.scalar(select(Event).where(Event.id == res_event_id).with_for_update())
    reservation = db.scalar(
        select(Reservation)
        .where(Reservation.id == reservation_id)
        .with_for_update()
    )
    if event is None or reservation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reservation or event not found",
        )

    # Lock reservation seats in deterministic Seat.id order
    res_seat_rows = db.execute(
        select(ReservationSeat, Seat)
        .join(Seat, Seat.id == ReservationSeat.seat_id)
        .where(ReservationSeat.reservation_id == reservation.id)
        .order_by(Seat.id.asc())
        .with_for_update()
    ).all()

    # If already confirmed, return existing booking idempotently (no duplicate payment/booking)
    if reservation.status == ReservationStatus.CONFIRMED:
        existing_booking = db.scalar(
            select(Booking).where(Booking.reservation_id == reservation.id)
        )
        if existing_booking is not None:
            return _build_booking_response(db, existing_booking)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Reservation is already confirmed",
        )

    if reservation.status == ReservationStatus.CANCELLED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cancelled reservation cannot be confirmed",
        )

    if event.status != EventStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot confirm booking for a cancelled event",
        )

    # Recheck expiry using authoritative clock_timestamp() AFTER acquiring all locks
    current_clock = _get_db_clock(db)
    if reservation.status == ReservationStatus.EXPIRED or reservation.expires_at <= current_clock:
        if reservation.status == ReservationStatus.ACTIVE:
            reservation.status = ReservationStatus.EXPIRED
            for _, seat in res_seat_rows:
                if seat.status == SeatStatus.HELD:
                    seat.status = SeatStatus.AVAILABLE
            db.commit()
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Reservation has expired and cannot be confirmed",
        )

    if not res_seat_rows:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Reservation contains no seats",
        )

    expected_total = sum(
        (rs.price_at_reservation for rs, _ in res_seat_rows), Decimal("0.00")
    )
    if payload.amount is not None and payload.amount != expected_total:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Payment amount {payload.amount} does not match reservation total {expected_total}",
        )

    tx_ref = _generate_ref("PAY")

    # Handle simulated payment failure: record FAILED attempt, keep reservation ACTIVE & seats HELD
    if not payload.simulate_success:
        failed_payment = Payment(
            reservation_id=reservation.id,
            user_id=user.id,
            booking_id=None,
            amount=expected_total,
            status=PaymentAttemptStatus.FAILED,
            transaction_reference=tx_ref,
            failure_reason="Simulated payment declined",
        )
        db.add(failed_payment)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"Simulated payment failed (ref: {tx_ref}). Your reservation remains active until expiry; please retry.",
        )

    # Verify all seats are still HELD before booking
    non_held = [seat for _, seat in res_seat_rows if seat.status != SeatStatus.HELD]
    if non_held:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="One or more seats are no longer held for this reservation",
        )

    try:
        booking = Booking(
            booking_reference=_generate_ref("BVX"),
            idempotency_key=idempotency_key,
            reservation_id=reservation.id,
            user_id=user.id,
            event_id=reservation.event_id,
            total_amount=expected_total,
            payment_status=PaymentStatus.PAID,
            booking_status=BookingStatus.CONFIRMED,
        )
        db.add(booking)
        db.flush()

        for rs, seat in res_seat_rows:
            seat.status = SeatStatus.BOOKED
            db.add(
                BookingSeat(
                    booking_id=booking.id,
                    seat_id=seat.id,
                    price_at_booking=rs.price_at_reservation,
                )
            )

        reservation.status = ReservationStatus.CONFIRMED
        db.add(
            Payment(
                reservation_id=reservation.id,
                user_id=user.id,
                booking_id=booking.id,
                amount=expected_total,
                status=PaymentAttemptStatus.SUCCESS,
                transaction_reference=tx_ref,
                failure_reason=None,
            )
        )
        db.commit()
        db.refresh(booking)
    except IntegrityError as exc:
        db.rollback()
        existing = db.scalar(
            select(Booking).where(Booking.reservation_id == reservation_id)
        )
        if existing is not None and existing.user_id == user.id:
            return _build_booking_response(db, existing)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Booking could not be confirmed due to a conflicting state",
        ) from exc

    return _build_booking_response(db, booking)


def list_user_bookings(db: Session, user: User) -> list[BookingResponse]:
    """Return booking history for the currently authenticated user."""
    bookings = list(
        db.scalars(
            select(Booking)
            .where(Booking.user_id == user.id)
            .order_by(Booking.created_at.desc())
        ).all()
    )
    return [_build_booking_response(db, b) for b in bookings]


def get_booking_detail(
    db: Session,
    user: User,
    booking_id: UUID,
) -> BookingResponse:
    """Return a single booking receipt for the owner or an administrator."""
    booking = db.get(Booking, booking_id)
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found",
        )
    if booking.user_id != user.id and user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to view this booking",
        )
    return _build_booking_response(db, booking)


def list_admin_bookings(
    db: Session,
    event_id: UUID | None = None,
    limit: int = 50,
    offset: int = 0,
) -> PaginatedAdminBookingsResponse:
    """List bookings across all customers for administrators with optional event filtering."""
    base_filter = []
    if event_id is not None:
        base_filter.append(Booking.event_id == event_id)

    total = db.scalar(
        select(func.count(Booking.id)).where(*base_filter)
    ) or 0

    bookings = list(
        db.scalars(
            select(Booking)
            .where(*base_filter)
            .order_by(Booking.created_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )

    items: list[AdminBookingResponse] = []
    for booking in bookings:
        base_resp = _build_booking_response(db, booking)
        customer = db.get(User, booking.user_id)
        items.append(
            AdminBookingResponse(
                **base_resp.model_dump(),
                customer=AdminBookingCustomerSummary.model_validate(customer),
            )
        )

    return PaginatedAdminBookingsResponse(
        total=int(total),
        limit=limit,
        offset=offset,
        items=items,
    )
