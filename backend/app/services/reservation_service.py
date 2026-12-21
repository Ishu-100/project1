from datetime import datetime, timedelta
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.booking import Reservation, ReservationSeat, ReservationStatus
from app.models.event import Event, EventStatus, Seat, SeatStatus
from app.models.user import User
from app.schemas.reservation import ReservationResponse, ReservationSeatResponse


def _get_db_clock(db: Session) -> datetime:
    """Fetch authoritative PostgreSQL wall-clock time via clock_timestamp()."""
    return db.execute(select(func.clock_timestamp())).scalar_one()


def _to_reservation_response(
    db: Session,
    reservation: Reservation,
    seat_pairs: list[tuple[Seat, Decimal]],
) -> ReservationResponse:
    now = _get_db_clock(db)
    is_truly_active = (
        reservation.status == ReservationStatus.ACTIVE and reservation.expires_at > now
    )
    remaining = max(0, int((reservation.expires_at - now).total_seconds())) if is_truly_active else 0

    ordered = sorted(seat_pairs, key=lambda pair: (pair[0].row_label, pair[0].seat_number))
    total_amount = sum((price for _, price in ordered), Decimal("0.00"))
    seat_items = [
        ReservationSeatResponse(
            id=seat.id,
            row_label=seat.row_label,
            seat_number=seat.seat_number,
            tier=seat.tier,
            price=price,
            status=seat.status,
        )
        for seat, price in ordered
    ]

    return ReservationResponse(
        id=reservation.id,
        user_id=reservation.user_id,
        event_id=reservation.event_id,
        status=reservation.status,
        expires_at=reservation.expires_at,
        remaining_seconds=remaining,
        created_at=reservation.created_at,
        total_amount=total_amount,
        seats=seat_items,
    )


def _fetch_reservation_seat_pairs(
    db: Session,
    reservation_id: UUID,
) -> list[tuple[Seat, Decimal]]:
    rows = db.execute(
        select(Seat, ReservationSeat.price_at_reservation)
        .join(ReservationSeat, ReservationSeat.seat_id == Seat.id)
        .where(ReservationSeat.reservation_id == reservation_id)
    ).all()
    return [(row[0], row[1]) for row in rows]


def create_reservation(
    db: Session,
    user: User,
    event_id: UUID,
    seat_ids: list[UUID],
) -> ReservationResponse:
    """Atomically lock and reserve available seats for an active event."""
    # Lock the event row first (consistent order: Event -> Reservation -> Seat)
    event = db.scalar(
        select(Event).where(Event.id == event_id).with_for_update()
    )
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found",
        )
    if event.status != EventStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot reserve seats for a cancelled event",
        )

    # Lock requested seats in deterministic ID order to prevent deadlocks
    sorted_seat_ids = sorted(seat_ids)
    seats = list(
        db.scalars(
            select(Seat)
            .where(Seat.id.in_(sorted_seat_ids), Seat.event_id == event_id)
            .order_by(Seat.id.asc())
            .with_for_update()
        ).all()
    )

    if len(seats) != len(sorted_seat_ids):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or more requested seats do not exist for this event",
        )

    unavailable = [s for s in seats if s.status != SeatStatus.AVAILABLE]
    if unavailable:
        labels = ", ".join(f"{s.row_label}{s.seat_number}" for s in unavailable)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Selected seats are no longer available: {labels}",
        )

    db_now = _get_db_clock(db)
    expires_at = db_now + timedelta(minutes=settings.RESERVATION_HOLD_MINUTES)

    reservation = Reservation(
        user_id=user.id,
        event_id=event_id,
        status=ReservationStatus.ACTIVE,
        expires_at=expires_at,
    )
    db.add(reservation)
    db.flush()

    seat_pairs: list[tuple[Seat, Decimal]] = []
    for seat in seats:
        seat.status = SeatStatus.HELD
        snapshot_price = seat.price
        db.add(
            ReservationSeat(
                reservation_id=reservation.id,
                seat_id=seat.id,
                event_id=event_id,
                price_at_reservation=snapshot_price,
            )
        )
        seat_pairs.append((seat, snapshot_price))

    db.commit()
    db.refresh(reservation)
    return _to_reservation_response(db, reservation, seat_pairs)


def list_user_reservations(db: Session, user: User) -> list[ReservationResponse]:
    """List reservations belonging to the currently authenticated customer."""
    reservations = list(
        db.scalars(
            select(Reservation)
            .where(Reservation.user_id == user.id)
            .order_by(Reservation.created_at.desc())
        ).all()
    )
    return [
        _to_reservation_response(db, res, _fetch_reservation_seat_pairs(db, res.id))
        for res in reservations
    ]


def get_reservation_detail(
    db: Session,
    user: User,
    reservation_id: UUID,
) -> ReservationResponse:
    """Return reservation details strictly for the owning customer."""
    reservation = db.get(Reservation, reservation_id)
    if reservation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reservation not found",
        )
    if reservation.user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to view this reservation",
        )

    seat_pairs = _fetch_reservation_seat_pairs(db, reservation.id)
    return _to_reservation_response(db, reservation, seat_pairs)


def cancel_reservation(
    db: Session,
    user: User,
    reservation_id: UUID,
) -> ReservationResponse:
    """Cancel an active reservation (owner only) and release HELD seats."""
    reservation = db.scalar(
        select(Reservation)
        .where(Reservation.id == reservation_id)
        .with_for_update()
    )
    if reservation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reservation not found",
        )
    if reservation.user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the reservation owner can cancel this reservation",
        )
    if reservation.status != ReservationStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Reservation cannot be cancelled (status: {reservation.status.value})",
        )

    seats = list(
        db.scalars(
            select(Seat)
            .join(ReservationSeat, ReservationSeat.seat_id == Seat.id)
            .where(ReservationSeat.reservation_id == reservation.id)
            .order_by(Seat.id.asc())
            .with_for_update()
        ).all()
    )

    if reservation.expires_at <= _get_db_clock(db):
        reservation.status = ReservationStatus.EXPIRED
        for seat in seats:
            if seat.status == SeatStatus.HELD:
                seat.status = SeatStatus.AVAILABLE
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Reservation has already expired",
        )

    reservation.status = ReservationStatus.CANCELLED
    for seat in seats:
        if seat.status == SeatStatus.HELD:
            seat.status = SeatStatus.AVAILABLE

    db.commit()
    db.refresh(reservation)
    seat_pairs = _fetch_reservation_seat_pairs(db, reservation.id)
    return _to_reservation_response(db, reservation, seat_pairs)


def expire_stale_reservations(db: Session) -> int:
    """
    Find and expire ACTIVE reservations past expires_at using row-level locking
    (FOR UPDATE SKIP LOCKED) and PostgreSQL clock_timestamp().
    """
    candidates = list(
        db.scalars(
            select(Reservation)
            .where(
                Reservation.status == ReservationStatus.ACTIVE,
                Reservation.expires_at <= func.clock_timestamp(),
            )
            .order_by(Reservation.id.asc())
            .with_for_update(skip_locked=True)
        ).all()
    )

    if not candidates:
        db.rollback()
        return 0

    expired_count = 0
    for reservation in candidates:
        seats = list(
            db.scalars(
                select(Seat)
                .join(ReservationSeat, ReservationSeat.seat_id == Seat.id)
                .where(ReservationSeat.reservation_id == reservation.id)
                .order_by(Seat.id.asc())
                .with_for_update()
            ).all()
        )

        # Recheck status and authoritative clock_timestamp() after acquiring all locks
        current_clock = _get_db_clock(db)
        if (
            reservation.status == ReservationStatus.ACTIVE
            and reservation.expires_at <= current_clock
        ):
            reservation.status = ReservationStatus.EXPIRED
            for seat in seats:
                # Never release already-BOOKED seats
                if seat.status == SeatStatus.HELD:
                    seat.status = SeatStatus.AVAILABLE
            expired_count += 1

    db.commit()
    return expired_count
