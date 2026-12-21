import apiClient from './client';

export async function fetchEvents() {
  const { data } = await apiClient.get('/events');
  return data;
}

export async function fetchEventById(eventId) {
  const { data } = await apiClient.get(`/events/${eventId}`);
  return data;
}

export async function fetchEventSeats(eventId) {
  const { data } = await apiClient.get(`/events/${eventId}/seats`);
  return data;
}
