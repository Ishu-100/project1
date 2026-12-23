import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { confirmReservation, fetchMyBookings } from '../api/bookings';
import { getErrorMessage } from '../api/client';
import { fetchEventById } from '../api/events';
import { cancelReservation, fetchReservationById } from '../api/reservations';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import { resolveEventMedia } from '../utils/eventMedia';
import { formatCountdown, formatCurrency, formatDateTime } from '../utils/format';

function EventThumb({ src, alt }) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className="h-full w-full bg-gradient-to-br from-[#191D23] via-[#222832] to-[#101216]"
        aria-label={alt}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className="h-full w-full object-cover"
    />
  );
}

export default function CheckoutPage() {
  const { reservationId } = useParams();
  const navigate = useNavigate();

  const [reservation, setReservation] = useState(null);
  const [event, setEvent] = useState(null);
  const [confirmedBookingId, setConfirmedBookingId] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const [paymentMessage, setPaymentMessage] = useState('');

  // Stable idempotency key per checkout mount for safe retry of successful confirm
  const idempotencyKey = useMemo(
    () => `web-${reservationId}-${crypto.randomUUID()}`,
    [reservationId]
  );

  const loadReservation = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchReservationById(reservationId);
      setReservation(data);
      setSecondsLeft(data.remaining_seconds ?? 0);

      // Load real event metadata & imagery for the reservation's event
      if (data.event_id) {
        try {
          const evData = await fetchEventById(data.event_id);
          setEvent(evData);
        } catch {
          // Non-blocking: checkout still works with reservation data alone
        }
      }

      // If already confirmed, locate the matching booking ID for direct receipt link
      if (data.status === 'CONFIRMED') {
        try {
          const bookings = await fetchMyBookings();
          const match = bookings.find((b) => b.reservation_id === data.id);
          if (match) setConfirmedBookingId(match.id);
        } catch {
          // Non-blocking
        }
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load reservation.'));
    } finally {
      setLoading(false);
    }
  }, [reservationId]);

  useEffect(() => {
    loadReservation();
  }, [loadReservation]);

  // Countdown anchored to server remaining_seconds to avoid browser clock skew
  useEffect(() => {
    if (!reservation || reservation.status !== 'ACTIVE') return undefined;
    const deadline = Date.now() + (reservation.remaining_seconds ?? 0) * 1000;
    const timer = setInterval(() => {
      const diff = Math.max(0, Math.floor((deadline - Date.now()) / 1000));
      setSecondsLeft(diff);
    }, 1000);
    return () => clearInterval(timer);
  }, [reservation]);

  const media = useMemo(() => resolveEventMedia(event), [event]);

  const handleConfirm = async (simulateSuccess) => {
    if (!reservation || submitting || cancelling) return;
    setSubmitting(true);
    setPaymentMessage('');
    setError('');
    try {
      const booking = await confirmReservation(reservationId, {
        simulateSuccess,
        amount: reservation.total_amount,
        idempotencyKey: simulateSuccess ? idempotencyKey : undefined,
      });
      navigate(`/bookings/${booking.id}`, { replace: true });
    } catch (err) {
      const status = err?.response?.status;
      const msg = getErrorMessage(err, 'Confirmation failed.');
      if (status === 402) {
        // Payment failed; reservation remains ACTIVE for retry
        setPaymentMessage(msg);
      } else if (status === 410 || status === 409) {
        setError(msg);
        await loadReservation();
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!reservation || cancelling || submitting) return;
    setCancelling(true);
    setError('');
    try {
      await cancelReservation(reservationId);
      navigate(`/events/${reservation.event_id}/seats`, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to cancel reservation.'));
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <div className="h-24 animate-pulse rounded-2xl border border-[#292F38] bg-[#191D23]" />
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <div className="h-80 animate-pulse rounded-2xl border border-[#292F38] bg-[#191D23] lg:col-span-7" />
          <div className="h-80 animate-pulse rounded-2xl border border-[#292F38] bg-[#191D23] lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (error && !reservation) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <div className="rounded-2xl border border-[#292F38] bg-[#191D23] p-10">
          <AlertCircle className="mx-auto h-8 w-8 text-rose-400" />
          <h1 className="mt-4 font-display text-xl font-bold text-[#E8EDF3]">
            Reservation Unavailable
          </h1>
          <p className="mt-2 text-sm text-[#B9C1CC]">{error}</p>
          <div className="mt-6 flex justify-center gap-3">
            <Button variant="secondary" onClick={loadReservation}>
              Retry
            </Button>
            <Link
              to="/"
              className="inline-flex items-center rounded-xl bg-[#769BCB] px-5 py-2.5 text-sm font-semibold text-[#101216]"
            >
              Browse Events
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isActive = reservation.status === 'ACTIVE' && secondsLeft > 0;
  const isConfirmed = reservation.status === 'CONFIRMED';

  return (
    <div className="bg-[#101216] pb-16 text-[#E8EDF3]">
      {/* Header Bar */}
      <header className="border-b border-[#292F38] bg-[#14171c]">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <Link
              to={`/events/${reservation.event_id}/seats`}
              className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-[#B9C1CC] transition-colors hover:text-[#E8EDF3]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Seat Map
            </Link>
            <h1 className="mt-2.5 font-display text-2xl font-bold tracking-tight text-[#E8EDF3] sm:text-3xl">
              Checkout &amp; Confirmation
            </h1>
            <p className="mt-1 font-mono text-xs text-[#B9C1CC]/70">
              Hold ID: {reservation.id}
            </p>
          </div>

          {/* Subtle Hold Countdown */}
          <div
            className={`flex items-center gap-3.5 rounded-2xl border px-5 py-3.5 ${
              isActive
                ? 'border-[#769BCB]/40 bg-[#191D23]'
                : isConfirmed
                  ? 'border-emerald-500/35 bg-emerald-500/10'
                  : 'border-rose-500/35 bg-rose-500/10'
            }`}
          >
            <Clock
              className={`h-5 w-5 ${
                isActive
                  ? 'text-[#769BCB]'
                  : isConfirmed
                    ? 'text-emerald-400'
                    : 'text-rose-400'
              }`}
            />
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#B9C1CC]">
                {isActive
                  ? 'Seat Hold Expires In'
                  : isConfirmed
                    ? 'Booking Status'
                    : `Hold ${reservation.status}`}
              </p>
              <p className="font-display text-2xl font-bold tracking-tight text-[#E8EDF3]">
                {isActive
                  ? formatCountdown(secondsLeft)
                  : isConfirmed
                    ? 'CONFIRMED'
                    : '00:00'}
              </p>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 pt-8 sm:px-6">
        {error && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3.5 text-sm text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {paymentMessage && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3.5 text-sm text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{paymentMessage}</span>
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-12">
          {/* LEFT COLUMN: EVENT INFO & TICKET BREAKDOWN */}
          <div className="space-y-6 lg:col-span-7">
            {/* Event Card */}
            {event && (
              <div className="grid overflow-hidden rounded-2xl border border-[#292F38] bg-[#191D23] sm:grid-cols-12">
                <div className="h-40 sm:col-span-5 sm:h-auto">
                  <EventThumb src={media.image} alt={event.title} />
                </div>
                <div className="p-5 sm:col-span-7">
                  <Badge tone="accent">{media.categoryLabel}</Badge>
                  <h2 className="mt-2.5 font-display text-xl font-bold text-[#E8EDF3]">
                    {event.title}
                  </h2>
                  <dl className="mt-3 space-y-1.5 text-xs text-[#B9C1CC]">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-3.5 w-3.5 text-[#769BCB]" />
                      <dd>{formatDateTime(event.event_date)}</dd>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 text-[#769BCB]" />
                      <dd>{event.venue}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            )}

            {/* Ticket-wise Price Breakdown */}
            <div className="rounded-2xl border border-[#292F38] bg-[#191D23] p-6">
              <div className="flex items-center justify-between border-b border-[#292F38] pb-4">
                <h2 className="font-display text-lg font-bold text-[#E8EDF3]">
                  Ticket Breakdown
                </h2>
                <span className="text-xs text-[#B9C1CC]">
                  {reservation.seats.length} seat{reservation.seats.length === 1 ? '' : 's'}
                </span>
              </div>

              <ul className="mt-3 divide-y divide-[#292F38]">
                {reservation.seats.map((seat) => (
                  <li key={seat.id} className="flex items-center justify-between py-3.5 text-sm">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#343c47] bg-[#101216] font-display text-xs font-bold text-[#E8EDF3]">
                        {seat.row_label}
                        {seat.seat_number}
                      </span>
                      <div>
                        <p className="font-medium text-[#E8EDF3]">
                          Row {seat.row_label}, Seat {seat.seat_number}
                        </p>
                        <p className="text-xs text-[#B9C1CC]/75">{seat.tier} Tier</p>
                      </div>
                    </div>
                    <span className="font-display font-semibold text-[#E8EDF3]">
                      {formatCurrency(seat.price)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex items-baseline justify-between border-t border-[#292F38] pt-4">
                <div>
                  <p className="text-sm font-medium text-[#B9C1CC]">Total Payable</p>
                  <p className="text-[11px] text-[#B9C1CC]/65">
                    Price locked from reservation snapshot
                  </p>
                </div>
                <p className="font-display text-2xl font-bold text-[#E8EDF3]">
                  {formatCurrency(reservation.total_amount)}
                </p>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: SIMULATED PAYMENT INTERFACE */}
          <aside className="lg:col-span-5">
            <div className="sticky top-24 rounded-2xl border border-[#292F38] bg-[#191D23] p-6">
              <div className="flex items-center gap-2.5 border-b border-[#292F38] pb-4">
                <CreditCard className="h-5 w-5 text-[#769BCB]" />
                <div>
                  <h2 className="font-display text-lg font-bold text-[#E8EDF3]">
                    Simulated Payment
                  </h2>
                  <p className="text-xs text-[#B9C1CC]/75">
                    Test confirmation or payment decline safely
                  </p>
                </div>
              </div>

              {isActive ? (
                <div className="mt-6 space-y-4">
                  <div className="rounded-xl border border-[#292F38] bg-[#101216]/70 p-4 text-xs leading-relaxed text-[#B9C1CC]">
                    <p className="flex items-center gap-2 font-medium text-[#E8EDF3]">
                      <ShieldCheck className="h-4 w-4 text-[#769BCB]" />
                      Atomic Booking Guarantee
                    </p>
                    <p className="mt-1.5">
                      Successful payment converts your held seats into a confirmed booking. If
                      payment is declined, your seats remain held until{' '}
                      <span className="text-[#E8EDF3]">
                        {formatDateTime(reservation.expires_at)}
                      </span>{' '}
                      so you can retry.
                    </p>
                  </div>

                  <Button
                    size="lg"
                    type="button"
                    disabled={submitting || cancelling}
                    onClick={() => handleConfirm(true)}
                    className="w-full"
                  >
                    <span>
                      {submitting
                        ? 'Confirming Booking...'
                        : `Pay ${formatCurrency(reservation.total_amount)} & Confirm`}
                    </span>
                    {!submitting && <ArrowRight className="h-4 w-4" />}
                  </Button>

                  <Button
                    variant="secondary"
                    size="md"
                    type="button"
                    disabled={submitting || cancelling}
                    onClick={() => handleConfirm(false)}
                    className="w-full"
                  >
                    <XCircle className="h-4 w-4 text-amber-300" />
                    <span>Simulate Payment Failure</span>
                  </Button>

                  <div className="border-t border-[#292F38] pt-4">
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      disabled={submitting || cancelling}
                      onClick={handleCancel}
                      className="w-full"
                    >
                      {cancelling ? 'Releasing Seats...' : 'Cancel Reservation & Release Seats'}
                    </Button>
                  </div>
                </div>
              ) : isConfirmed ? (
                <div className="mt-6 space-y-4">
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
                    <p className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      This reservation is already confirmed.
                    </p>
                  </div>
                  {confirmedBookingId ? (
                    <Link
                      to={`/bookings/${confirmedBookingId}`}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#769BCB] px-5 py-3 text-sm font-semibold text-[#101216] hover:bg-[#89add9]"
                    >
                      <span>View Booking Receipt</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  ) : (
                    <Link
                      to="/bookings"
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#769BCB] px-5 py-3 text-sm font-semibold text-[#101216] hover:bg-[#89add9]"
                    >
                      <span>Go to My Bookings</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  )}
                </div>
              ) : (
                <div className="mt-6 space-y-4">
                  <p className="text-sm text-[#B9C1CC]">
                    This reservation is no longer active ({reservation.status}). Select available
                    seats again to start a new hold.
                  </p>
                  <div className="flex flex-col gap-2.5">
                    <Link
                      to={`/events/${reservation.event_id}/seats`}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#769BCB] px-5 py-3 text-sm font-semibold text-[#101216] hover:bg-[#89add9]"
                    >
                      <span>Select Seats Again</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      onClick={loadReservation}
                      className="w-full"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Refresh Status</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
