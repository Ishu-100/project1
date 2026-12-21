import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getErrorMessage } from '../api/client';
import { fetchMyReservations } from '../api/reservations';
import { formatCountdown, formatCurrency, formatDateTime } from '../utils/format';

export default function ReservationsPage() {
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const data = await fetchMyReservations();
        setReservations(data);
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load reservations.'));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const badgeClass = (status) => {
    switch (status) {
      case 'ACTIVE':
        return 'bg-amber-50 text-amber-800';
      case 'CONFIRMED':
        return 'bg-emerald-50 text-emerald-700';
      case 'EXPIRED':
        return 'bg-slate-100 text-slate-600';
      case 'CANCELLED':
        return 'bg-red-50 text-red-700';
      default:
        return 'bg-slate-100 text-slate-600';
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">My Reservations</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track your 5-minute seat holds and resume checkout for active reservations.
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
      ) : reservations.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-base font-medium text-slate-700">No reservations found.</p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {reservations.map((r) => {
            const isActive = r.status === 'ACTIVE' && r.remaining_seconds > 0;
            return (
              <div
                key={r.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass(r.status)}`}
                    >
                      {r.status}
                    </span>
                    {isActive && (
                      <span className="font-mono text-xs font-semibold text-amber-800">
                        {formatCountdown(r.remaining_seconds)} left
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-900">
                    Seats: {r.seats.map((s) => `${s.row_label}${s.seat_number}`).join(', ')}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Created {formatDateTime(r.created_at)} &bull; Expires {formatDateTime(r.expires_at)}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                  <p className="text-lg font-bold text-slate-900">
                    {formatCurrency(r.total_amount)}
                  </p>
                  {isActive ? (
                    <Link
                      to={`/checkout/${r.id}`}
                      className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700"
                    >
                      Resume Checkout
                    </Link>
                  ) : (
                    <Link
                      to={`/events/${r.event_id}`}
                      className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      View Event
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
