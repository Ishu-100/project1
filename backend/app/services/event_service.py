import string
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.models.booking import Booking, BookingStatus, Reservation, ReservationStatus
from app.models.event import Event, EventStatus, Seat, SeatStatus
from app.schemas.event import (
    EventCreateRequest,
    EventResponse,
    EventStatsItem,
    EventUpdateRequest,
    OverallStatsResponse,
    SeatSummary,
)


def _build_seat_summary(db: Session, event_id: UUID) -> SeatSummary:
    """Compute seat availability counts for a single event."""
    row = db.execute(
        select(
            func.count(Seat.id).label("total"),
            func.coalesce(
                func.sum(case((Seat.status == SeatStatus.AVAILABLE, 1), else_=0)), 0
            ).label("available"),
            func.coalesce(
                func.sum(case((Seat.status == SeatStatus.HELD, 1), else_=0)), 0
            ).label("held"),
            func.coalesce(
                func.sum(case((Seat.status == SeatStatus.BOOKED, 1), else_=0)), 0
            ).label("booked"),
        ).where(Seat.event_id == event_id)
    ).one()

    return SeatSummary(
        total_seats=int(row.total),
        available_seats=int(row.available),
        held_seats=int(row.held),
        booked_seats=int(row.booked),
    )


def _to_event_response(db: Session, event: Event) -> EventResponse:
    return EventResponse(
        id=event.id,
        title=event.title,
        description=event.description,
        venue=event.venue,
        event_date=event.event_date,
        status=event.status,
        created_at=event.created_at,
        updated_at=event.updated_at,
        seat_summary=_build_seat_summary(db, event.id),
    )


def create_event_with_seats(db: Session, payload: EventCreateRequest) -> EventResponse:
    """Create an event and atomically generate its seat grid."""
    event = Event(
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        venue=payload.venue.strip(),
        event_date=payload.event_date,
        status=EventStatus.ACTIVE,
    )
    db.add(event)
    db.flush()  # Populate event.id before generating seats

    cfg = payload.seat_config
    seats: list[Seat] = []
    for row_idx in range(cfg.rows):
        row_label = string.ascii_uppercase[row_idx]
        is_vip = row_idx < cfg.vip_rows
        tier = "VIP" if is_vip else "STANDARD"
        price = cfg.vip_price if is_vip else cfg.standard_price

        for seat_num in range(1, cfg.seats_per_row + 1):
            seats.append(
                Seat(
                    event_id=event.id,
                    row_label=row_label,
                    seat_number=seat_num,
                    tier=tier,
                    price=price,
                    status=SeatStatus.AVAILABLE,
                )
            )

    db.add_all(seats)
    db.commit()
    db.refresh(event)
    return _to_event_response(db, event)


def list_events(db: Session, include_cancelled: bool = False) -> list[EventResponse]:
    """List events ordered by event_date ascending."""
    stmt = select(Event).order_by(Event.event_date.asc())
    if not include_cancelled:
        stmt = stmt.where(Event.status == EventStatus.ACTIVE)
    events = list(db.scalars(stmt).all())
    return [_to_event_response(db, event) for event in events]


def get_event_or_404(db: Session, event_id: UUID) -> Event:
    event = db.get(Event, event_id)
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found",
        )
    return event


def get_event_detail(db: Session, event_id: UUID) -> EventResponse:
    event = get_event_or_404(db, event_id)
    return _to_event_response(db, event)


def get_event_seats(db: Session, event_id: UUID) -> list[Seat]:
    get_event_or_404(db, event_id)
    return list(
        db.scalars(
            select(Seat)
            .where(Seat.event_id == event_id)
            .order_by(Seat.row_label.asc(), Seat.seat_number.asc())
        ).all()
    )


def update_event(
    db: Session, event_id: UUID, payload: EventUpdateRequest
) -> EventResponse:
    """Update event fields; cancelling an event releases any active held reservations."""
    # Lock the event row first to match the reservation locking order (Event -> Reservation -> Seat)
    event = db.scalar(select(Event).where(Event.id == event_id).with_for_update())
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found",
        )

    if payload.title is not None:
        event.title = payload.title.strip()
    if payload.description is not None:
        event.description = payload.description.strip()
    if payload.venue is not None:
        event.venue = payload.venue.strip()
    if payload.event_date is not None:
        event.event_date = payload.event_date
    if payload.status is not None:
        event.status = payload.status
        if payload.status == EventStatus.CANCELLED:
            # Lock active reservations in deterministic ID order, then HELD seats in deterministic ID order
            active_reservations = db.scalars(
                select(Reservation)
                .where(
                    Reservation.event_id == event.id,
                    Reservation.status == ReservationStatus.ACTIVE,
                )
                .order_by(Reservation.id.asc())
                .with_for_update()
            ).all()
            for res in active_reservations:
                res.status = ReservationStatus.CANCELLED

            held_seats = db.scalars(
                select(Seat)
                .where(Seat.event_id == event.id, Seat.status == SeatStatus.HELD)
                .order_by(Seat.id.asc())
                .with_for_update()
            ).all()
            for seat in held_seats:
                seat.status = SeatStatus.AVAILABLE

    db.commit()
    db.refresh(event)
    return _to_event_response(db, event)


def get_booking_stats(db: Session) -> OverallStatsResponse:
    """Compute overall and per-event booking & revenue statistics."""
    events = list(db.scalars(select(Event).order_by(Event.event_date.asc())).all())

    event_items: list[EventStatsItem] = []
    total_seats = 0
    available_seats = 0
    held_seats = 0
    booked_seats = 0
    total_confirmed_bookings = 0
    total_revenue = Decimal("0.00")

    for ev in events:
        summary = _build_seat_summary(db, ev.id)
        booking_agg = db.execute(
            select(
                func.count(Booking.id).label("cnt"),
                func.coalesce(func.sum(Booking.total_amount), Decimal("0.00")).label("rev"),
            ).where(
                Booking.event_id == ev.id,
                Booking.booking_status == BookingStatus.CONFIRMED,
            )
        ).one()

        ev_bookings = int(booking_agg.cnt)
        ev_revenue = Decimal(booking_agg.rev)
        occupancy = (
            round((summary.booked_seats / summary.total_seats) * 100, 2)
            if summary.total_seats > 0
            else 0.0
        )

        event_items.append(
            EventStatsItem(
                event_id=ev.id,
                title=ev.title,
                status=ev.status,
                total_seats=summary.total_seats,
                available_seats=summary.available_seats,
                held_seats=summary.held_seats,
                booked_seats=summary.booked_seats,
                occupancy_percent=occupancy,
                confirmed_bookings=ev_bookings,
                revenue=ev_revenue,
            )
        )

        total_seats += summary.total_seats
        available_seats += summary.available_seats
        held_seats += summary.held_seats
        booked_seats += summary.booked_seats
        total_confirmed_bookings += ev_bookings
        total_revenue += ev_revenue

    return OverallStatsResponse(
        total_events=len(events),
        active_events=sum(1 for e in events if e.status == EventStatus.ACTIVE),
        total_seats=total_seats,
        available_seats=available_seats,
        held_seats=held_seats,
        booked_seats=booked_seats,
        total_confirmed_bookings=total_confirmed_bookings,
        total_revenue=total_revenue,
        events=event_items,
    )
