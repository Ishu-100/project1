import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getErrorMessage } from '../api/client';
import { fetchEvents } from '../api/events';
import { formatDateTime } from '../utils/format';

export default function EventsPage() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('ALL');

  const loadEvents = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchEvents();
      setEvents(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load upcoming events.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEvents();
  }, []);

  const filteredEvents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return events.filter((ev) => {
      const matchesQuery =
        !query ||
        ev.title.toLowerCase().includes(query) ||
        ev.venue.toLowerCase().includes(query) ||
        (ev.description || '').toLowerCase().includes(query);

      const available = ev.seat_summary?.available_seats ?? 0;
      const matchesAvailability =
        availabilityFilter === 'ALL' ||
        (availabilityFilter === 'AVAILABLE' && available > 0) ||
        (availabilityFilter === 'SOLD_OUT' && available === 0);

      return matchesQuery && matchesAvailability;
    });
  }, [events, search, availabilityFilter]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Upcoming Events</h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse live events, inspect real-time seat maps, and hold seats for 5 minutes.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title or venue..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 sm:w-64"
          />
          <select
            value={availabilityFilter}
            onChange={(e) => setAvailabilityFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            <option value="ALL">All Availability</option>
            <option value="AVAILABLE">Seats Available</option>
            <option value="SOLD_OUT">Sold Out</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
            />
          ))}
        </div>
      ) : error ? (
        <div className="mt-8 rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-medium text-red-700">{error}</p>
          <button
            type="button"
            onClick={loadEvents}
            className="mt-3 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-base font-medium text-slate-700">No matching events found.</p>
          <p className="mt-1 text-sm text-slate-500">
            Try clearing your search or filter criteria.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredEvents.map((ev) => {
            const { available_seats = 0, total_seats = 0 } = ev.seat_summary || {};
            const isSoldOut = available_seats === 0;
            return (
              <article
                key={ev.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        isSoldOut
                          ? 'bg-red-50 text-red-700'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {isSoldOut ? 'Sold Out' : `${available_seats} / ${total_seats} available`}
                    </span>
                    <span className="text-xs font-medium text-slate-400">
                      {ev.status}
                    </span>
                  </div>

                  <h2 className="mt-3 text-xl font-bold text-slate-900">{ev.title}</h2>
                  <p className="mt-1.5 line-clamp-2 text-sm text-slate-600">
                    {ev.description || 'Join us for this live event.'}
                  </p>

                  <dl className="mt-4 space-y-1.5 text-sm text-slate-600">
                    <div className="flex items-center gap-2">
                      <dt className="font-medium text-slate-500">Date:</dt>
                      <dd>{formatDateTime(ev.event_date)}</dd>
                    </div>
                    <div className="flex items-center gap-2">
                      <dt className="font-medium text-slate-500">Venue:</dt>
                      <dd>{ev.venue}</dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100">
                  <Link
                    to={`/events/${ev.id}`}
                    className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
                  >
                    View Event &amp; Select Seats
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
