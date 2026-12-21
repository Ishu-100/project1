import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  cancelAdminEvent,
  createAdminEvent,
  fetchAdminBookings,
  fetchAdminStats,
  fetchAllEventsForAdmin,
  updateAdminEvent,
} from '../api/admin';
import { getErrorMessage } from '../api/client';
import { fetchEventSeats } from '../api/events';
import { formatCurrency, formatDateTime } from '../utils/format';

const TABS = [
  { id: 'overview', label: 'Overview & Stats' },
  { id: 'events', label: 'Event Management' },
  { id: 'seats', label: 'Seat Inspector' },
  { id: 'bookings', label: 'Booking Management' },
];

const INITIAL_CREATE_FORM = {
  title: '',
  description: '',
  venue: '',
  event_date: '',
  rows: 4,
  seats_per_row: 8,
  vip_rows: 1,
  vip_price: '150.00',
  standard_price: '75.00',
};

function toLocalDateTimeInput(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

export default function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState('overview');
  const [stats, setStats] = useState(null);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Create Event state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createForm, setCreateForm] = useState(INITIAL_CREATE_FORM);
  const [creating, setCreating] = useState(false);

  // Edit Event modal state (metadata only - never status)
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    venue: '',
    event_date: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Cancel Event confirmation dialog
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  // Seat Inspector state
  const [inspectorEventId, setInspectorEventId] = useState('');
  const [inspectorSeats, setInspectorSeats] = useState([]);
  const [loadingSeats, setLoadingSeats] = useState(false);

  // Booking Management state
  const [bookingFilterEventId, setBookingFilterEventId] = useState('');
  const [bookingsData, setBookingsData] = useState({ total: 0, limit: 20, offset: 0, items: [] });
  const [loadingBookings, setLoadingBookings] = useState(false);

  const loadCoreData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [statsRes, eventsRes] = await Promise.all([
        fetchAdminStats(),
        fetchAllEventsForAdmin(),
      ]);
      setStats(statsRes);
      setEvents(eventsRes);
      setInspectorEventId((prev) => prev || (eventsRes[0]?.id ?? ''));
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load admin dashboard data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCoreData();
  }, [loadCoreData]);

  const loadInspectorSeats = useCallback(async (eventId) => {
    if (!eventId) {
      setInspectorSeats([]);
      return;
    }
    setLoadingSeats(true);
    try {
      const data = await fetchEventSeats(eventId);
      setInspectorSeats(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load event seat layout.'));
    } finally {
      setLoadingSeats(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'seats' && inspectorEventId) {
      loadInspectorSeats(inspectorEventId);
    }
  }, [activeTab, inspectorEventId, loadInspectorSeats]);

  const loadBookings = useCallback(
    async (offset = 0) => {
      setLoadingBookings(true);
      try {
        const data = await fetchAdminBookings({
          eventId: bookingFilterEventId,
          limit: 20,
          offset,
        });
        setBookingsData(data);
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load bookings.'));
      } finally {
        setLoadingBookings(false);
      }
    },
    [bookingFilterEventId]
  );

  useEffect(() => {
    if (activeTab === 'bookings') {
      loadBookings(0);
    }
  }, [activeTab, loadBookings]);

  const seatsByRow = useMemo(() => {
    const grouped = {};
    for (const s of inspectorSeats) {
      if (!grouped[s.row_label]) grouped[s.row_label] = [];
      grouped[s.row_label].push(s);
    }
    return Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b));
  }, [inspectorSeats]);

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    setSuccessMsg('');
    try {
      await createAdminEvent({
        title: createForm.title,
        description: createForm.description || null,
        venue: createForm.venue,
        event_date: new Date(createForm.event_date).toISOString(),
        seat_config: {
          rows: Number(createForm.rows),
          seats_per_row: Number(createForm.seats_per_row),
          vip_rows: Number(createForm.vip_rows),
          vip_price: createForm.vip_price,
          standard_price: createForm.standard_price,
        },
      });
      setCreateForm(INITIAL_CREATE_FORM);
      setShowCreateForm(false);
      setSuccessMsg('Event created and seats generated successfully.');
      await loadCoreData();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to create event.'));
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (ev) => {
    setEditTarget(ev);
    setEditForm({
      title: ev.title,
      description: ev.description || '',
      venue: ev.venue,
      event_date: toLocalDateTimeInput(ev.event_date),
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    setError('');
    setSuccessMsg('');
    try {
      // Only send metadata fields; never send status during a normal edit
      await updateAdminEvent(editTarget.id, {
        title: editForm.title,
        description: editForm.description,
        venue: editForm.venue,
        event_date: new Date(editForm.event_date).toISOString(),
      });
      setEditTarget(null);
      setSuccessMsg('Event updated successfully.');
      await loadCoreData();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update event.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmCancelEvent = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setError('');
    setSuccessMsg('');
    try {
      await cancelAdminEvent(cancelTarget.id);
      setCancelTarget(null);
      setSuccessMsg(`Event "${cancelTarget.title}" cancelled and held seats released.`);
      await loadCoreData();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to cancel event.'));
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
        <p className="mt-3 text-sm text-slate-500">Loading Admin Dashboard...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Administrator Console
          </span>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Admin Dashboard</h1>
        </div>
        <button
          type="button"
          onClick={loadCoreData}
          className="w-fit rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Refresh Data
        </button>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-indigo-600 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          {successMsg}
        </div>
      )}

      {/* A. OVERVIEW & STATS */}
      {activeTab === 'overview' && stats && (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium uppercase text-slate-500">Total Events</p>
              <p className="mt-1 text-3xl font-bold text-slate-900">{stats.total_events}</p>
              <p className="mt-1 text-xs text-emerald-700">{stats.active_events} active</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium uppercase text-slate-500">Confirmed Bookings</p>
              <p className="mt-1 text-3xl font-bold text-slate-900">
                {stats.total_confirmed_bookings}
              </p>
              <p className="mt-1 text-xs text-slate-500">Across all events</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium uppercase text-slate-500">Total Revenue</p>
              <p className="mt-1 text-3xl font-bold text-slate-900">
                {formatCurrency(stats.total_revenue)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Confirmed &amp; paid</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium uppercase text-slate-500">Total Seats</p>
              <p className="mt-1 text-3xl font-bold text-slate-900">{stats.total_seats}</p>
              <p className="mt-1 text-xs text-slate-600">
                {stats.available_seats} avail &bull; {stats.held_seats} held &bull;{' '}
                {stats.booked_seats} booked
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-6 py-4">
              <h2 className="text-lg font-bold text-slate-900">Per-Event Statistics</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Event</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3">Available</th>
                    <th className="px-6 py-3">Held</th>
                    <th className="px-6 py-3">Booked</th>
                    <th className="px-6 py-3">Occupancy</th>
                    <th className="px-6 py-3">Bookings</th>
                    <th className="px-6 py-3 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats.events.map((ev) => (
                    <tr key={ev.event_id} className="hover:bg-slate-50">
                      <td className="px-6 py-3.5 font-medium text-slate-900">{ev.title}</td>
                      <td className="px-6 py-3.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            ev.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {ev.status}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-slate-700">{ev.available_seats}</td>
                      <td className="px-6 py-3.5 text-amber-700">{ev.held_seats}</td>
                      <td className="px-6 py-3.5 text-slate-900 font-medium">{ev.booked_seats}</td>
                      <td className="px-6 py-3.5 text-slate-700">{ev.occupancy_percent}%</td>
                      <td className="px-6 py-3.5 text-slate-700">{ev.confirmed_bookings}</td>
                      <td className="px-6 py-3.5 text-right font-semibold text-slate-900">
                        {formatCurrency(ev.revenue)}
                      </td>
                    </tr>
                  ))}
                  {stats.events.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-6 py-8 text-center text-slate-500">
                        No events created yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* B. EVENT MANAGEMENT */}
      {activeTab === 'events' && (
        <div className="mt-6 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">All Events ({events.length})</h2>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              {showCreateForm ? 'Close Form' : '+ Create New Event'}
            </button>
          </div>

          {showCreateForm && (
            <form
              onSubmit={handleCreateEvent}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <h3 className="text-base font-bold text-slate-900">Create Event &amp; Seat Grid</h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Title</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={createForm.title}
                    onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Venue</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={createForm.venue}
                    onChange={(e) => setCreateForm({ ...createForm, venue: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">Description</label>
                  <textarea
                    rows={2}
                    value={createForm.description}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, description: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Date &amp; Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={createForm.event_date}
                    onChange={(e) => setCreateForm({ ...createForm, event_date: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Rows</label>
                    <input
                      type="number"
                      min={1}
                      max={26}
                      required
                      value={createForm.rows}
                      onChange={(e) => setCreateForm({ ...createForm, rows: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Seats/Row</label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      required
                      value={createForm.seats_per_row}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, seats_per_row: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">VIP Rows</label>
                    <input
                      type="number"
                      min={0}
                      max={26}
                      required
                      value={createForm.vip_rows}
                      onChange={(e) => setCreateForm({ ...createForm, vip_rows: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">VIP Price ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={createForm.vip_price}
                    onChange={(e) => setCreateForm({ ...createForm, vip_price: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Standard Price ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={createForm.standard_price}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, standard_price: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create Event'}
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        ev.status === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {ev.status}
                    </span>
                    <span className="text-xs text-slate-500">
                      {ev.seat_summary.available_seats} avail / {ev.seat_summary.held_seats} held /{' '}
                      {ev.seat_summary.booked_seats} booked
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-lg font-bold text-slate-900">{ev.title}</h3>
                  <p className="text-sm text-slate-600">
                    {formatDateTime(ev.event_date)} &bull; {ev.venue}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setInspectorEventId(ev.id);
                      setActiveTab('seats');
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Inspect Seats
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(ev)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Edit Metadata
                  </button>
                  {ev.status === 'ACTIVE' && (
                    <button
                      type="button"
                      onClick={() => setCancelTarget(ev)}
                      className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      Cancel Event
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* C. SEAT INSPECTOR (READ-ONLY) */}
      {activeTab === 'seats' && (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Seat Layout Inspector</h2>
              <p className="text-xs text-slate-500">
                Read-only view of real-time seat statuses (AVAILABLE, HELD, BOOKED).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={inspectorEventId}
                onChange={(e) => setInspectorEventId(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({ev.status})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => loadInspectorSeats(inspectorEventId)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Refresh
              </button>
            </div>
          </div>

          {loadingSeats ? (
            <div className="py-12 text-center text-sm text-slate-500">Loading seats...</div>
          ) : seatsByRow.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">No seats found.</div>
          ) : (
            <div className="mt-6 space-y-3 overflow-x-auto">
              {seatsByRow.map(([rowLabel, rowSeats]) => (
                <div key={rowLabel} className="flex items-center justify-center gap-2">
                  <span className="w-6 text-center text-xs font-bold text-slate-500">
                    {rowLabel}
                  </span>
                  <div className="flex gap-2">
                    {rowSeats.map((s) => {
                      const style =
                        s.status === 'AVAILABLE'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          : s.status === 'HELD'
                            ? 'border-amber-300 bg-amber-100 text-amber-800'
                            : 'border-slate-400 bg-slate-200 text-slate-700';
                      return (
                        <div
                          key={s.id}
                          title={`${s.row_label}${s.seat_number} • ${s.tier} • ${formatCurrency(s.price)} • ${s.status}`}
                          className={`flex h-11 w-12 flex-col items-center justify-center rounded-lg border text-[11px] font-semibold ${style}`}
                        >
                          <span>
                            {s.row_label}
                            {s.seat_number}
                          </span>
                          <span className="text-[9px] font-normal opacity-80">{s.tier}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-6 border-t border-slate-100 pt-4 text-xs text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border border-emerald-300 bg-emerald-50" />
              AVAILABLE
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border border-amber-300 bg-amber-100" />
              HELD
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border border-slate-400 bg-slate-200" />
              BOOKED
            </span>
          </div>
        </div>
      )}

      {/* D. BOOKING MANAGEMENT */}
      {activeTab === 'bookings' && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              All Bookings ({bookingsData.total})
            </h2>
            <select
              value={bookingFilterEventId}
              onChange={(e) => setBookingFilterEventId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All Events</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {loadingBookings ? (
              <div className="py-12 text-center text-sm text-slate-500">Loading bookings...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Reference</th>
                      <th className="px-5 py-3">Customer</th>
                      <th className="px-5 py-3">Event</th>
                      <th className="px-5 py-3">Seats</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Amount</th>
                      <th className="px-5 py-3 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bookingsData.items.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-800">
                          {b.booking_reference}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-slate-900">{b.customer.name}</p>
                          <p className="text-xs text-slate-500">{b.customer.email}</p>
                        </td>
                        <td className="px-5 py-3.5 text-slate-700">{b.event.title}</td>
                        <td className="px-5 py-3.5 text-xs text-slate-600">
                          {b.seats.map((s) => `${s.row_label}${s.seat_number}`).join(', ')}
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                            {b.booking_status}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right font-semibold text-slate-900">
                          {formatCurrency(b.total_amount)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Link
                            to={`/bookings/${b.id}`}
                            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                          >
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                    {bookingsData.items.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                          No bookings found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {bookingsData.total > bookingsData.limit && (
            <div className="flex items-center justify-between text-sm">
              <button
                type="button"
                disabled={bookingsData.offset === 0}
                onClick={() => loadBookings(Math.max(0, bookingsData.offset - bookingsData.limit))}
                className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-xs text-slate-500">
                Showing {bookingsData.offset + 1}–
                {Math.min(bookingsData.offset + bookingsData.items.length, bookingsData.total)} of{' '}
                {bookingsData.total}
              </span>
              <button
                type="button"
                disabled={bookingsData.offset + bookingsData.limit >= bookingsData.total}
                onClick={() => loadBookings(bookingsData.offset + bookingsData.limit)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {/* EDIT EVENT MODAL */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-lg font-bold text-slate-900">Edit Event Metadata</h3>
            <p className="mt-1 text-xs text-slate-500">
              Updates title, description, venue, or date without changing seat layout or event
              status.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Title</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Venue</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={editForm.venue}
                  onChange={(e) => setEditForm({ ...editForm, venue: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Date &amp; Time</label>
                <input
                  type="datetime-local"
                  required
                  value={editForm.event_date}
                  onChange={(e) => setEditForm({ ...editForm, event_date: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Description</label>
                <textarea
                  rows={2}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CANCEL EVENT CONFIRMATION DIALOG */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Cancel Event?</h3>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to cancel <strong>{cancelTarget.title}</strong>? Active
              reservations will be cancelled and held seats will be released.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Keep Event
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleConfirmCancelEvent}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {cancelling ? 'Cancelling...' : 'Confirm Cancel Event'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
