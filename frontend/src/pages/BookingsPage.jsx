import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchMyBookings } from '../api/bookings';
import { getErrorMessage } from '../api/client';
import { formatCurrency, formatDateTime } from '../utils/format';

export default function BookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const data = await fetchMyBookings();
        setBookings(data);
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load booking history.'));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">My Bookings</h1>
          <p className="mt-1 text-sm text-slate-600">
            View your confirmed tickets and download/open booking receipts.
          </p>
        </div>
        <Link
          to="/"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Browse Events
        </Link>
      </div>

      {loading ? (
        <div className="mt-10 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
        </div>
      ) : error ? (
        <div className="mt-8 rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {error}
        </div>
      ) : bookings.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-base font-medium text-slate-700">You have no confirmed bookings yet.</p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Find an Event
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {bookings.map((b) => (
            <div
              key={b.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    {b.booking_status}
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-600">
                    {b.booking_reference}
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-bold text-slate-900">{b.event.title}</h2>
                <p className="text-sm text-slate-600">
                  {formatDateTime(b.event.event_date)} &bull; {b.event.venue}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Seats: {b.seats.map((s) => `${s.row_label}${s.seat_number}`).join(', ')} &bull; Booked{' '}
                  {formatDateTime(b.created_at)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                <p className="text-xl font-bold text-slate-900">{formatCurrency(b.total_amount)}</p>
                <Link
                  to={`/bookings/${b.id}`}
                  className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  View Receipt
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
