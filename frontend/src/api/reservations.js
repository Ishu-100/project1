import apiClient from './client';

export async function createReservation(eventId, seatIds) {
  const { data } = await apiClient.post(`/events/${eventId}/reservations`, {
    seat_ids: seatIds,
  });
  return data;
}

export async function fetchMyReservations() {
  const { data } = await apiClient.get('/reservations');
  return data;
}

export async function fetchReservationById(reservationId) {
  const { data } = await apiClient.get(`/reservations/${reservationId}`);
  return data;
}

export async function cancelReservation(reservationId) {
  const { data } = await apiClient.delete(`/reservations/${reservationId}`);
  return data;
}
