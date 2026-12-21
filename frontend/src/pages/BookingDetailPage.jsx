import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchBookingById } from '../api/bookings';
import { getErrorMessage } from '../api/client';
import { formatCurrency, formatDateTime } from '../utils/format';

export default function BookingDetailPage() {
  const { bookingId } = useParams();
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const data = await fetchBookingById(bookingId);
        if (active) setBooking(data);
      } catch (err) {
        if (active) setError(getErrorMessage(err, 'Failed to load booking receipt.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [bookingId]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-medium text-red-700">{error || 'Booking not found.'}</p>
          <Link
            to="/bookings"
            className="mt-4 inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            Back to Booking History
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-6">
          <div>
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              {booking.booking_status} &bull; {booking.payment_status}
            </span>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">Booking Confirmed</h1>
            <p className="mt-1 text-sm text-slate-600">
              Reference:{' '}
              <span className="font-mono font-bold text-slate-900">{booking.booking_reference}</span>
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs text-slate-500">Booked On</p>
            <p className="text-sm font-medium text-slate-800">{formatDateTime(booking.created_at)}</p>
          </div>
        </div>

        {/* Event Info */}
        <div className="mt-6 rounded-xl bg-slate-50 p-4">
          <h2 className="text-base font-bold text-slate-900">{booking.event.title}</h2>
          <p className="mt-1 text-sm text-slate-600">
            {formatDateTime(booking.event.event_date)} &bull; {booking.event.venue}
          </p>
        </div>

        {/* Seats */}
        <div className="mt-6">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Confirmed Seats
          </h3>
          <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {booking.seats.map((seat) => (
              <li key={seat.seat_id} className="flex items-center justify-between px-4 py-3 text-sm">
                <div>
                  <span className="font-semibold text-slate-900">
                    Seat {seat.row_label}{seat.seat_number}
                  </span>
                  <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                    {seat.tier}
                  </span>
                </div>
                <span className="font-semibold text-slate-900">
                  {formatCurrency(seat.price_at_booking)}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Total & Payment Reference */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5">
          <div className="text-xs text-slate-500">
            {booking.payment && (
              <p>
                Payment Ref:{' '}
                <span className="font-mono text-slate-700">
                  {booking.payment.transaction_reference}
                </span>
              </p>
            )}
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">Total Paid</p>
            <p className="text-2xl font-bold text-slate-900">
              {formatCurrency(booking.total_amount)}
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to="/bookings"
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            All My Bookings
          </Link>
          <Link
            to="/"
            className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Browse More Events
          </Link>
        </div>
      </div>
    </div>
  );
}
