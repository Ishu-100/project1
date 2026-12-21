import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { confirmReservation } from '../api/bookings';
import { getErrorMessage } from '../api/client';
import { cancelReservation, fetchReservationById } from '../api/reservations';
import { formatCountdown, formatCurrency, formatDateTime } from '../utils/format';

export default function CheckoutPage() {
  const { reservationId } = useParams();
  const navigate = useNavigate();

  const [reservation, setReservation] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const [paymentMessage, setPaymentMessage] = useState('');

  // Stable idempotency key per checkout page mount for safe retry of successful confirm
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
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load reservation.'));
    } finally {
      setLoading(false);
    }
  }, [reservationId]);

  useEffect(() => {
    loadReservation();
  }, [loadReservation]);

  // Display countdown based on backend expires_at / remaining_seconds (backend remains authoritative)
  useEffect(() => {
    if (!reservation || reservation.status !== 'ACTIVE') return undefined;
    const timer = setInterval(() => {
      const diff = Math.max(
        0,
        Math.floor((new Date(reservation.expires_at).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    }, 1000);
    return () => clearInterval(timer);
  }, [reservation]);

  const handleConfirm = async (simulateSuccess) => {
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
    setCancelling(true);
    setError('');
    try {
      await cancelReservation(reservationId);
      navigate(`/events/${reservation.event_id}`, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to cancel reservation.'));
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
        <p className="mt-3 text-sm text-slate-500">Loading reservation...</p>
      </div>
    );
  }

  if (error && !reservation) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-medium text-red-700">{error}</p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            Browse Events
          </Link>
        </div>
      </div>
    );
  }

  const isActive = reservation.status === 'ACTIVE' && secondsLeft > 0;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
              Checkout &amp; Simulated Payment
            </span>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Complete Your Booking</h1>
            <p className="mt-1 text-xs text-slate-500">
              Reservation ID: <span className="font-mono">{reservation.id}</span>
            </p>
          </div>

          <div
            className={`rounded-xl border px-4 py-3 text-center ${
              isActive
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            <p className="text-xs font-medium uppercase tracking-wide">
              {isActive ? 'Hold Expires In' : `Status: ${reservation.status}`}
            </p>
            <p className="mt-0.5 font-mono text-2xl font-bold">
              {isActive ? formatCountdown(secondsLeft) : '00:00'}
            </p>
          </div>
        </div>

        {error && (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {paymentMessage && (
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
            {paymentMessage}
          </div>
        )}

        {/* Reserved Seats */}
        <div className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Reserved Seats
          </h2>
          <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {reservation.seats.map((seat) => (
              <li key={seat.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <div>
                  <span className="font-semibold text-slate-900">
                    Seat {seat.row_label}{seat.seat_number}
                  </span>
                  <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                    {seat.tier}
                  </span>
                </div>
                <span className="font-semibold text-slate-900">{formatCurrency(seat.price)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6 flex items-center justify-between rounded-xl bg-slate-50 px-4 py-4">
          <div>
            <p className="text-sm font-medium text-slate-600">Total Payable</p>
            <p className="text-xs text-slate-400">
              Expires at {formatDateTime(reservation.expires_at)}
            </p>
          </div>
          <p className="text-2xl font-bold text-slate-900">
            {formatCurrency(reservation.total_amount)}
          </p>
        </div>

        {/* Payment Simulation Actions */}
        {isActive ? (
          <div className="mt-6 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={submitting || cancelling}
                onClick={() => handleConfirm(true)}
                className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? 'Processing...' : 'Pay & Confirm Booking (Success)'}
              </button>

              <button
                type="button"
                disabled={submitting || cancelling}
                onClick={() => handleConfirm(false)}
                className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-50"
              >
                Simulate Payment Failure
              </button>
            </div>

            <button
              type="button"
              disabled={submitting || cancelling}
              onClick={handleCancel}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              {cancelling ? 'Cancelling...' : 'Cancel Reservation & Release Seats'}
            </button>
          </div>
        ) : (
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to={`/events/${reservation.event_id}`}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Select Seats Again
            </Link>
            <Link
              to="/reservations"
              className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              View My Reservations
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
