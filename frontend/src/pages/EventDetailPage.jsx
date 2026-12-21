import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { getErrorMessage } from '../api/client';
import { fetchEventById, fetchEventSeats } from '../api/events';
import { createReservation } from '../api/reservations';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatDateTime } from '../utils/format';

const MAX_SELECTABLE_SEATS = 20;

export default function EventDetailPage() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const [event, setEvent] = useState(null);
  const [seats, setSeats] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reserving, setReserving] = useState(false);
  const [error, setError] = useState('');
  const [bannerError, setBannerError] = useState('');

  const loadData = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const [evData, seatData] = await Promise.all([
          fetchEventById(eventId),
          fetchEventSeats(eventId),
        ]);
        setEvent(evData);
        setSeats(seatData);
        // Drop any selected seats that are no longer AVAILABLE
        const availableSet = new Set(
          seatData.filter((s) => s.status === 'AVAILABLE').map((s) => s.id)
        );
        setSelectedIds((prev) => prev.filter((id) => availableSet.has(id)));
      } catch (err) {
        if (!silent) {
          setError(getErrorMessage(err, 'Failed to load event details.'));
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [eventId]
  );

  useEffect(() => {
    loadData();
    const interval = setInterval(() => loadData({ silent: true }), 8000);
    return () => clearInterval(interval);
  }, [loadData]);

  const seatsByRow = useMemo(() => {
    const grouped = {};
    for (const seat of seats) {
      if (!grouped[seat.row_label]) grouped[seat.row_label] = [];
      grouped[seat.row_label].push(seat);
    }
    return Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b));
  }, [seats]);

  const tierPricing = useMemo(() => {
    const map = new Map();
    for (const seat of seats) {
      if (!map.has(seat.tier)) map.set(seat.tier, seat.price);
    }
    return Array.from(map.entries());
  }, [seats]);

  const selectedSeats = useMemo(
    () => seats.filter((s) => selectedIds.includes(s.id)),
    [seats, selectedIds]
  );

  const totalPrice = useMemo(
    () => selectedSeats.reduce((sum, s) => sum + Number(s.price), 0),
    [selectedSeats]
  );

  const toggleSeat = (seat) => {
    if (seat.status !== 'AVAILABLE') return;
    setBannerError('');
    setSelectedIds((prev) => {
      if (prev.includes(seat.id)) {
        return prev.filter((id) => id !== seat.id);
      }
      if (prev.length >= MAX_SELECTABLE_SEATS) {
        setBannerError(`You can select at most ${MAX_SELECTABLE_SEATS} seats per reservation.`);
        return prev;
      }
      return [...prev, seat.id];
    });
  };

  const handleReserve = async () => {
    if (!user) {
      navigate('/login', { state: { from: location } });
      return;
    }
    if (selectedIds.length === 0) return;

    setReserving(true);
    setBannerError('');
    try {
      const reservation = await createReservation(eventId, selectedIds);
      navigate(`/checkout/${reservation.id}`);
    } catch (err) {
      const status = err?.response?.status;
      setBannerError(getErrorMessage(err, 'Could not reserve selected seats.'));
      if (status === 409) {
        await loadData({ silent: true });
      }
    } finally {
      setReserving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
        <p className="mt-3 text-sm text-slate-500">Loading event and seat map...</p>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-medium text-red-700">{error || 'Event not found.'}</p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            Back to Events
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Link to="/" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">
        &larr; Back to Events
      </Link>

      {/* Event Header */}
      <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  event.status === 'ACTIVE'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-red-50 text-red-700'
                }`}
              >
                {event.status}
              </span>
              <span className="text-xs text-slate-500">
                {event.seat_summary.available_seats} of {event.seat_summary.total_seats} seats available
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">{event.title}</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              {event.description || 'Live event.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-700">
              <span>
                <strong>Date:</strong> {formatDateTime(event.event_date)}
              </span>
              <span>
                <strong>Venue:</strong> {event.venue}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            {tierPricing.map(([tier, price]) => (
              <div
                key={tier}
                className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-right"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{tier}</p>
                <p className="text-lg font-bold text-slate-900">{formatCurrency(price)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {bannerError && (
        <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {bannerError}
        </div>
      )}

      {/* Main Content: Seat Map + Selection Summary */}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <h2 className="text-lg font-bold text-slate-900">Select Your Seats</h2>
            <button
              type="button"
              onClick={() => loadData({ silent: true })}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Refresh Availability
            </button>
          </div>

          {/* Stage Indicator */}
          <div className="mx-auto mt-5 mb-6 max-w-md rounded-lg bg-slate-800 py-1.5 text-center text-xs font-semibold uppercase tracking-widest text-slate-200">
            Stage / Screen
          </div>

          {/* Seat Rows */}
          <div className="space-y-3 overflow-x-auto pb-2">
            {seatsByRow.map(([rowLabel, rowSeats]) => (
              <div key={rowLabel} className="flex items-center justify-center gap-2">
                <span className="w-6 text-center text-xs font-bold text-slate-500">{rowLabel}</span>
                <div className="flex gap-2">
                  {rowSeats.map((seat) => {
                    const isSelected = selectedIds.includes(seat.id);
                    const isAvailable = seat.status === 'AVAILABLE';
                    const isHeld = seat.status === 'HELD';
                    const isBooked = seat.status === 'BOOKED';

                    let seatStyle =
                      'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer';
                    if (isSelected) {
                      seatStyle =
                        'border-indigo-600 bg-indigo-600 text-white shadow-sm cursor-pointer';
                    } else if (isHeld) {
                      seatStyle =
                        'border-amber-300 bg-amber-100 text-amber-800 cursor-not-allowed opacity-80';
                    } else if (isBooked) {
                      seatStyle =
                        'border-slate-300 bg-slate-200 text-slate-500 cursor-not-allowed opacity-75';
                    }

                    return (
                      <button
                        key={seat.id}
                        type="button"
                        disabled={!isAvailable}
                        onClick={() => toggleSeat(seat)}
                        title={`${seat.row_label}${seat.seat_number} • ${seat.tier} • ${formatCurrency(seat.price)} (${seat.status})`}
                        className={`flex h-10 w-10 flex-col items-center justify-center rounded-lg border text-xs font-semibold transition-colors ${seatStyle}`}
                      >
                        <span>{seat.row_label}{seat.seat_number}</span>
                        {seat.tier === 'VIP' && !isBooked && (
                          <span className="text-[9px] leading-none opacity-80">VIP</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Legend */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-5 border-t border-slate-100 pt-4 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <span className="h-4 w-4 rounded border border-emerald-300 bg-emerald-50" />
              <span>Available</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-4 w-4 rounded border border-indigo-600 bg-indigo-600" />
              <span>Selected</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-4 w-4 rounded border border-amber-300 bg-amber-100" />
              <span>Held (Reserved)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-4 w-4 rounded border border-slate-300 bg-slate-200" />
              <span>Booked</span>
            </div>
          </div>
        </div>

        {/* Selection Summary Panel */}
        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Your Selection</h2>
          <p className="mt-1 text-xs text-slate-500">
            Select up to {MAX_SELECTABLE_SEATS} available seats to hold for 5 minutes.
          </p>

          {selectedSeats.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
              Click available seats on the map to begin.
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {selectedSeats.map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <span className="font-semibold text-slate-800">
                      Seat {s.row_label}{s.seat_number}
                    </span>
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                      {s.tier}
                    </span>
                  </div>
                  <span className="font-medium text-slate-900">{formatCurrency(s.price)}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4">
            <span className="text-sm font-medium text-slate-600">Total Amount</span>
            <span className="text-xl font-bold text-slate-900">{formatCurrency(totalPrice)}</span>
          </div>

          <button
            type="button"
            disabled={selectedSeats.length === 0 || reserving || event.status !== 'ACTIVE'}
            onClick={handleReserve}
            className="mt-5 w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {reserving
              ? 'Reserving Seats...'
              : user
                ? `Reserve ${selectedSeats.length || ''} Seat${selectedSeats.length === 1 ? '' : 's'}`
                : 'Sign in to Reserve Seats'}
          </button>
        </aside>
      </div>
    </div>
  );
}
