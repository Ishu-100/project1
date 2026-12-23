import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  MapPin,
  RefreshCw,
  Ticket,
  X,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { getErrorMessage } from '../api/client';
import { fetchEventById, fetchEventSeats } from '../api/events';
import {
  cancelReservation,
  createReservation,
  fetchMyReservations,
} from '../api/reservations';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { formatCountdown, formatCurrency, formatDateTime } from '../utils/format';

const MAX_SELECTABLE_SEATS = 20;

export default function EventDetailPage() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const [event, setEvent] = useState(null);
  const [seats, setSeats] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [activeHold, setActiveHold] = useState(null);
  const [holdSecondsLeft, setHoldSecondsLeft] = useState(0);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reserving, setReserving] = useState(false);
  const [cancellingHold, setCancellingHold] = useState(false);
  const [error, setError] = useState('');
  const [bannerError, setBannerError] = useState('');

  const loadData = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError('');

      try {
        const [evData, seatData] = await Promise.all([
          fetchEventById(eventId),
          fetchEventSeats(eventId),
        ]);
        setEvent(evData);
        setSeats(seatData);

        const availableSet = new Set(
          seatData.filter((s) => s.status === 'AVAILABLE').map((s) => s.id)
        );
        setSelectedIds((prev) => prev.filter((id) => availableSet.has(id)));

        if (user) {
          try {
            const myRes = await fetchMyReservations();
            const activeForEvent = myRes.find(
              (r) =>
                r.event_id === eventId &&
                r.status === 'ACTIVE' &&
                (r.remaining_seconds ?? 0) > 0
            );
            setActiveHold(activeForEvent || null);
            setHoldSecondsLeft(activeForEvent?.remaining_seconds ?? 0);
          } catch {
            // Non-blocking: ignore reservation lookup failure if token just expired
          }
        } else {
          setActiveHold(null);
          setHoldSecondsLeft(0);
        }
      } catch (err) {
        if (!silent) {
          setError(getErrorMessage(err, 'Failed to load seat map.'));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [eventId, user]
  );

  useEffect(() => {
    loadData();
    const interval = setInterval(() => loadData({ silent: true }), 8000);
    return () => clearInterval(interval);
  }, [loadData]);

  // Display countdown for any existing active hold anchored to server remaining_seconds
  useEffect(() => {
    if (!activeHold || activeHold.status !== 'ACTIVE') return undefined;
    const deadline = Date.now() + (activeHold.remaining_seconds ?? 0) * 1000;
    const timer = setInterval(() => {
      const diff = Math.max(0, Math.floor((deadline - Date.now()) / 1000));
      setHoldSecondsLeft(diff);
      if (diff === 0) {
        loadData({ silent: true });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [activeHold, loadData]);

  const seatsByRow = useMemo(() => {
    const grouped = {};
    for (const seat of seats) {
      if (!grouped[seat.row_label]) grouped[seat.row_label] = [];
      grouped[seat.row_label].push(seat);
    }
    return Object.entries(grouped)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([rowLabel, rowSeats]) => [
        rowLabel,
        [...rowSeats].sort((a, b) => a.seat_number - b.seat_number),
      ]);
  }, [seats]);

  const tierPricing = useMemo(() => {
    const map = new Map();
    for (const seat of seats) {
      if (!map.has(seat.tier)) map.set(seat.tier, seat.price);
    }
    return Array.from(map.entries());
  }, [seats]);

  const selectedSeats = useMemo(
    () =>
      seats
        .filter((s) => selectedIds.includes(s.id))
        .sort((a, b) =>
          a.row_label === b.row_label
            ? a.seat_number - b.seat_number
            : a.row_label.localeCompare(b.row_label)
        ),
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
        setBannerError(`Maximum ${MAX_SELECTABLE_SEATS} seats can be reserved per transaction.`);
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
    if (selectedIds.length === 0 || reserving) return;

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

  const handleCancelActiveHold = async () => {
    if (!activeHold || cancellingHold) return;
    setCancellingHold(true);
    setBannerError('');
    try {
      await cancelReservation(activeHold.id);
      setActiveHold(null);
      setHoldSecondsLeft(0);
      await loadData({ silent: true });
    } catch (err) {
      setBannerError(getErrorMessage(err, 'Failed to cancel active hold.'));
    } finally {
      setCancellingHold(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="h-24 animate-pulse rounded-2xl border border-[#292F38] bg-[#191D23]" />
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <div className="h-96 animate-pulse rounded-2xl border border-[#292F38] bg-[#191D23] lg:col-span-8" />
          <div className="h-80 animate-pulse rounded-2xl border border-[#292F38] bg-[#191D23] lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <div className="rounded-2xl border border-[#292F38] bg-[#191D23] p-10">
          <p className="font-display text-xl font-semibold text-[#E8EDF3]">
            Unable to Load Seat Map
          </p>
          <p className="mt-2 text-sm text-[#B9C1CC]">{error || 'Event not found.'}</p>
          <div className="mt-6 flex justify-center gap-3">
            <Button variant="secondary" onClick={() => loadData()}>
              Retry
            </Button>
            <Link
              to="/"
              className="inline-flex items-center rounded-xl bg-[#769BCB] px-5 py-2.5 text-sm font-semibold text-[#101216]"
            >
              Back to Events
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isEventActive = event.status === 'ACTIVE';

  return (
    <div className="bg-[#101216] pb-32 text-[#E8EDF3] lg:pb-16">
      {/* A. PAGE HEADER */}
      <header className="border-b border-[#292F38] bg-[#14171c]">
        <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
          <Link
            to={`/events/${eventId}`}
            className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-[#B9C1CC] transition-colors hover:text-[#E8EDF3]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Event Details
          </Link>

          <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Badge tone={isEventActive ? 'available' : 'soldout'}>
                  {isEventActive
                    ? `${event.seat_summary.available_seats} of ${event.seat_summary.total_seats} available`
                    : 'Cancelled'}
                </Badge>
                {tierPricing.map(([tier, price]) => (
                  <Badge key={tier} tone="neutral">
                    {tier} &bull; {formatCurrency(price)}
                  </Badge>
                ))}
              </div>

              <h1 className="mt-2.5 font-display text-2xl font-bold tracking-tight text-[#E8EDF3] sm:text-3xl">
                {event.title}
              </h1>

              <div className="mt-2.5 flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-[#B9C1CC] sm:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-[#769BCB]" />
                  {formatDateTime(event.event_date)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#769BCB]" />
                  {event.venue}
                </span>
              </div>
            </div>

            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={() => loadData({ silent: true })}
              disabled={refreshing}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Syncing...' : 'Refresh Seats'}</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
        {/* Active Hold Banner (if customer navigated back from checkout or refreshed) */}
        {activeHold && holdSecondsLeft > 0 && (
          <div className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-[#769BCB]/40 bg-[#191D23] p-5 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#769BCB]" />
              <div>
                <p className="font-display text-sm font-semibold text-[#E8EDF3]">
                  You have an active 5-minute seat hold (
                  <span className="font-mono text-[#769BCB]">
                    {formatCountdown(holdSecondsLeft)}
                  </span>{' '}
                  remaining)
                </p>
                <p className="mt-0.5 text-xs text-[#B9C1CC]">
                  Seats: {activeHold.seats.map((s) => `${s.row_label}${s.seat_number}`).join(', ')}{' '}
                  &bull; Total {formatCurrency(activeHold.total_amount)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                type="button"
                disabled={cancellingHold}
                onClick={handleCancelActiveHold}
              >
                {cancellingHold ? 'Releasing...' : 'Release Hold'}
              </Button>
              <Button
                size="sm"
                type="button"
                onClick={() => navigate(`/checkout/${activeHold.id}`)}
              >
                <span>Resume Checkout</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}

        {/* Error / Conflict Banner */}
        {bannerError && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3.5 text-sm text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{bannerError}</span>
          </div>
        )}

        {/* MAIN GRID: B. SEAT MAP + C. BOOKING SUMMARY */}
        <div className="grid gap-8 lg:grid-cols-12">
          {/* B. SEAT MAP */}
          <section className="rounded-2xl border border-[#292F38] bg-[#191D23] p-5 sm:p-8 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#292F38] pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#E8EDF3]">
                  Interactive Seat Map
                </h2>
                <p className="text-xs text-[#B9C1CC]">
                  Select up to {MAX_SELECTABLE_SEATS} available seats. Held and booked seats are
                  locked.
                </p>
              </div>
            </div>

            {/* Stage / Screen Indicator */}
            <div className="mx-auto mt-6 mb-8 max-w-md">
              <div className="h-2 rounded-full bg-gradient-to-r from-transparent via-[#769BCB]/70 to-transparent" />
              <p className="mt-2 text-center text-[11px] font-semibold uppercase tracking-[0.28em] text-[#B9C1CC]/70">
                Stage / Screen
              </p>
            </div>

            {/* Seat Rows (horizontally scrollable on narrow screens) */}
            <div className="space-y-3 overflow-x-auto pb-3">
              {seatsByRow.map(([rowLabel, rowSeats]) => (
                <div key={rowLabel} className="flex min-w-max items-center justify-center gap-3">
                  <span className="w-6 text-center font-display text-xs font-bold text-[#B9C1CC]/70">
                    {rowLabel}
                  </span>

                  <div className="flex gap-2">
                    {rowSeats.map((seat) => {
                      const isSelected = selectedIds.includes(seat.id);
                      const isAvailable = seat.status === 'AVAILABLE' && isEventActive;
                      const isHeld = seat.status === 'HELD';
                      const isBooked = seat.status === 'BOOKED';
                      const isVip = seat.tier === 'VIP';

                      let seatClasses =
                        'border-[#343c47] bg-[#101216] text-[#E8EDF3] hover:border-[#769BCB]/80 hover:bg-[#232934] cursor-pointer';
                      if (isSelected) {
                        seatClasses =
                          'border-[#769BCB] bg-[#769BCB] text-[#101216] shadow-md shadow-[#769BCB]/25 scale-[1.04] cursor-pointer';
                      } else if (isHeld) {
                        seatClasses =
                          'border-amber-500/30 bg-amber-500/10 text-amber-300/75 cursor-not-allowed';
                      } else if (isBooked) {
                        seatClasses =
                          'border-[#292F38] bg-[#13161b] text-[#B9C1CC]/25 cursor-not-allowed';
                      } else if (!isEventActive) {
                        seatClasses =
                          'border-[#292F38] bg-[#13161b] text-[#B9C1CC]/30 cursor-not-allowed';
                      } else if (isVip) {
                        seatClasses =
                          'border-[#769BCB]/50 bg-[#18202c] text-[#E8EDF3] hover:border-[#769BCB] hover:bg-[#769BCB]/20 cursor-pointer';
                      }

                      return (
                        <button
                          key={seat.id}
                          type="button"
                          disabled={!isAvailable}
                          onClick={() => toggleSeat(seat)}
                          aria-pressed={isSelected}
                          aria-label={`Seat ${seat.row_label}${seat.seat_number}, ${seat.tier}, ${formatCurrency(seat.price)}, ${isSelected ? 'Selected' : seat.status}`}
                          title={`${seat.row_label}${seat.seat_number} • ${seat.tier} • ${formatCurrency(seat.price)} (${seat.status})`}
                          className={`flex h-11 w-11 flex-col items-center justify-center rounded-xl border text-xs font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#769BCB] ${seatClasses}`}
                        >
                          <span className={isBooked ? 'line-through' : ''}>
                            {seat.row_label}
                            {seat.seat_number}
                          </span>
                          {isVip && (
                            <span
                              className={`text-[9px] uppercase leading-none ${
                                isSelected
                                  ? 'text-[#101216]/80'
                                  : isBooked
                                    ? 'text-[#B9C1CC]/25'
                                    : 'text-[#769BCB]'
                              }`}
                            >
                              VIP
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <span className="w-6 text-center font-display text-xs font-bold text-[#B9C1CC]/70">
                    {rowLabel}
                  </span>
                </div>
              ))}
            </div>

            {/* Compact Legend */}
            <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-[#292F38] pt-5 text-xs text-[#B9C1CC]">
              <span className="inline-flex items-center gap-2">
                <span className="h-4 w-4 rounded border border-[#343c47] bg-[#101216]" />
                Available
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-4 w-4 rounded border border-[#769BCB]/50 bg-[#18202c]" />
                VIP Available
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-4 w-4 rounded border border-[#769BCB] bg-[#769BCB]" />
                Selected
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-4 w-4 rounded border border-amber-500/30 bg-amber-500/10" />
                Held
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-4 w-4 rounded border border-[#292F38] bg-[#13161b]" />
                Booked
              </span>
            </div>
          </section>

          {/* C. BOOKING SUMMARY PANEL */}
          <aside className="lg:col-span-4">
            <div className="sticky top-24 rounded-2xl border border-[#292F38] bg-[#191D23] p-6">
              <div className="flex items-center justify-between border-b border-[#292F38] pb-4">
                <h2 className="font-display text-lg font-bold text-[#E8EDF3]">
                  Booking Summary
                </h2>
                <span className="rounded-full bg-[#292F38] px-2.5 py-0.5 text-xs font-medium text-[#E8EDF3]">
                  {selectedSeats.length} selected
                </span>
              </div>

              {selectedSeats.length === 0 ? (
                <div className="mt-6 rounded-xl border border-dashed border-[#292F38] bg-[#101216]/50 p-6 text-center">
                  <Ticket className="mx-auto h-5 w-5 text-[#769BCB]/70" />
                  <p className="mt-2 text-sm text-[#B9C1CC]">
                    Select available seats on the map to build your reservation.
                  </p>
                </div>
              ) : (
                <>
                  <div className="mt-4 flex items-center justify-between">
                    <span className="text-xs text-[#B9C1CC]">Selected Seats</span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="inline-flex items-center gap-1 text-xs text-[#B9C1CC] hover:text-[#E8EDF3]"
                    >
                      <X className="h-3 w-3" />
                      Clear
                    </button>
                  </div>

                  <ul className="mt-3 max-h-60 divide-y divide-[#292F38] overflow-y-auto pr-1">
                    {selectedSeats.map((s) => (
                      <li key={s.id} className="flex items-center justify-between py-2.5 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="font-display font-semibold text-[#E8EDF3]">
                            {s.row_label}
                            {s.seat_number}
                          </span>
                          <span className="rounded bg-[#292F38] px-1.5 py-0.5 text-[10px] font-medium uppercase text-[#B9C1CC]">
                            {s.tier}
                          </span>
                        </div>
                        <span className="font-medium text-[#E8EDF3]">
                          {formatCurrency(s.price)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <div className="mt-5 flex items-baseline justify-between border-t border-[#292F38] pt-4">
                <span className="text-sm text-[#B9C1CC]">Total Amount</span>
                <span className="font-display text-2xl font-bold text-[#E8EDF3]">
                  {formatCurrency(totalPrice)}
                </span>
              </div>

              <p className="mt-2 text-[11px] leading-relaxed text-[#B9C1CC]/75">
                Seats are held for 5 minutes upon reservation. Final expiry is enforced by the
                server.
              </p>

              <Button
                size="lg"
                type="button"
                disabled={selectedSeats.length === 0 || reserving || !isEventActive}
                onClick={handleReserve}
                className="mt-5 w-full"
              >
                <span>
                  {reserving
                    ? 'Reserving Seats...'
                    : !isEventActive
                      ? 'Event Cancelled'
                      : user
                        ? `Reserve ${selectedSeats.length || ''} Seat${selectedSeats.length === 1 ? '' : 's'}`
                        : 'Sign in to Reserve'}
                </span>
                {!reserving && isEventActive && <ArrowRight className="h-4 w-4" />}
              </Button>
            </div>
          </aside>
        </div>
      </div>

      {/* MOBILE STICKY SUMMARY & CTA */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#292F38] bg-[#101216]/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#B9C1CC]/75">
              {selectedSeats.length} seat{selectedSeats.length === 1 ? '' : 's'} selected
            </p>
            <p className="font-display text-lg font-bold text-[#E8EDF3]">
              {formatCurrency(totalPrice)}
            </p>
          </div>
          <Button
            size="md"
            type="button"
            disabled={selectedSeats.length === 0 || reserving || !isEventActive}
            onClick={handleReserve}
          >
            <span>
              {reserving ? 'Reserving...' : user ? 'Reserve Seats' : 'Sign in'}
            </span>
            {!reserving && isEventActive && <ArrowRight className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
