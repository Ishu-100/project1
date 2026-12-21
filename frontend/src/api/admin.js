import apiClient from './client';

export async function fetchAdminStats() {
  const { data } = await apiClient.get('/stats');
  return data;
}

export async function fetchAllEventsForAdmin() {
  const { data } = await apiClient.get('/events', {
    params: { include_cancelled: true },
  });
  return data;
}

export async function createAdminEvent(payload) {
  const { data } = await apiClient.post('/events', payload);
  return data;
}

export async function updateAdminEvent(eventId, payload) {
  const { data } = await apiClient.patch(`/events/${eventId}`, payload);
  return data;
}

export async function cancelAdminEvent(eventId) {
  const { data } = await apiClient.patch(`/events/${eventId}`, {
    status: 'CANCELLED',
  });
  return data;
}

export async function fetchAdminBookings({ eventId = '', limit = 25, offset = 0 } = {}) {
  const params = { limit, offset };
  if (eventId) {
    params.event_id = eventId;
  }
  const { data } = await apiClient.get('/admin/bookings', { params });
  return data;
}
