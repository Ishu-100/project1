import apiClient from './client';

export async function confirmReservation(
  reservationId,
  { simulateSuccess = true, amount = null, idempotencyKey = null } = {}
) {
  const headers = {};
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  const payload = {
    simulate_success: simulateSuccess,
  };
  if (amount !== null) {
    payload.amount = amount;
  }
  const { data } = await apiClient.post(
    `/reservations/${reservationId}/confirm`,
    payload,
    { headers }
  );
  return data;
}

export async function fetchMyBookings() {
  const { data } = await apiClient.get('/bookings');
  return data;
}

export async function fetchBookingById(bookingId) {
  const { data } = await apiClient.get(`/bookings/${bookingId}`);
  return data;
}
