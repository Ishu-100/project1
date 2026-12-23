import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  MapPin,
  Receipt,
  Ticket,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { fetchBookingById } from '../api/bookings';
import { getErrorMessage } from '../api/client';
import Badge from '../components/ui/Badge';
import { resolveEventMedia } from '../utils/eventMedia';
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
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="h-96 animate-pulse rounded-2xl border border-[#292F38] bg-[#191D23]" />
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <div className="rounded-2xl border border-[#292F38] bg-[#191D23] p-10">
          <AlertCircle className="mx-auto h-8 w-8 text-rose-400" />
          <p className="mt-4 font-display text-lg font-semibold text-[#E8EDF3]">
            Receipt Unavailable
          </p>
          <p className="mt-2 text-sm text-[#B9C1CC]">{error || 'Booking not found.'}</p>
          <Link
            to="/bookings"
            className="mt-6 inline-flex items-center rounded-xl bg-[#769BCB] px-5 py-2.5 text-sm font-semibold text-[#101216]"
          >
            Back to My Bookings
          </Link>
        </div>
      </div>
    );
  }

  const media = resolveEventMedia(booking.event);

  return (
    <div className="bg-[#101216] px-4 py-12 text-[#E8EDF3] sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="animate-fade-up overflow-hidden rounded-2xl border border-[#292F38] bg-[#191D23]">
          {/* Confirmation Header */}
          <div className="border-b border-[#292F38] bg-gradient-to-br from-[#191D23] to-[#13171d] p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <Badge tone="available">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {booking.booking_status} &bull; {booking.payment_status}
                </Badge>
                <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-[#E8EDF3] sm:text-3xl">
                  Booking Confirmed
                </h1>
                <p className="mt-1.5 text-sm text-[#B9C1CC]">
                  Booking Reference:{' '}
                  <span className="font-mono font-semibold text-[#E8EDF3]">
                    {booking.booking_reference}
                  </span>
                </p>
              </div>

              <div className="text-left sm:text-right">
                <p className="text-xs uppercase tracking-wider text-[#B9C1CC]/70">Booked On</p>
                <p className="mt-1 text-sm font-medium text-[#E8EDF3]">
                  {formatDateTime(booking.created_at)}
                </p>
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-8">
            {/* Event Summary */}
            <div className="rounded-xl border border-[#292F38] bg-[#101216]/70 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge tone="accent">{media.categoryLabel}</Badge>
                <span className="font-mono text-[11px] text-[#B9C1CC]/60">
                  Event ID: {booking.event.id.slice(0, 8)}
                </span>
              </div>
              <h2 className="mt-3 font-display text-xl font-bold text-[#E8EDF3]">
                {booking.event.title}
              </h2>
              <div className="mt-2.5 flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-[#B9C1CC] sm:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-[#769BCB]" />
                  {formatDateTime(booking.event.event_date)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#769BCB]" />
                  {booking.event.venue}
                </span>
              </div>
            </div>

            {/* Confirmed Seats */}
            <div>
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#B9C1CC]">
                <Ticket className="h-3.5 w-3.5 text-[#769BCB]" />
                Confirmed Seats ({booking.seats.length})
              </h3>
              <ul className="mt-3 divide-y divide-[#292F38] rounded-xl border border-[#292F38] bg-[#101216]/50">
                {booking.seats.map((seat) => (
                  <li
                    key={seat.seat_id}
                    className="flex items-center justify-between px-4 py-3.5 text-sm"
                  >
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#343c47] bg-[#191D23] font-display text-xs font-bold text-[#E8EDF3]">
                        {seat.row_label}
                        {seat.seat_number}
                      </span>
                      <div>
                        <span className="font-medium text-[#E8EDF3]">
                          Row {seat.row_label}, Seat {seat.seat_number}
                        </span>
                        <span className="ml-2 rounded bg-[#292F38] px-2 py-0.5 text-[10px] font-medium uppercase text-[#B9C1CC]">
                          {seat.tier}
                        </span>
                      </div>
                    </div>
                    <span className="font-display font-semibold text-[#E8EDF3]">
                      {formatCurrency(seat.price_at_booking)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Payment Reference & Total */}
            <div className="flex flex-col justify-between gap-4 border-t border-[#292F38] pt-6 sm:flex-row sm:items-end">
              <div className="space-y-1 text-xs text-[#B9C1CC]">
                {booking.payment && (
                  <p className="inline-flex items-center gap-1.5">
                    <Receipt className="h-3.5 w-3.5 text-[#769BCB]" />
                    <span>
                      Payment Reference:{' '}
                      <span className="font-mono text-[#E8EDF3]">
                        {booking.payment.transaction_reference}
                      </span>
                    </span>
                  </p>
                )}
              </div>

              <div className="text-left sm:text-right">
                <p className="text-xs uppercase tracking-wider text-[#B9C1CC]/70">
                  Final Amount Paid
                </p>
                <p className="mt-0.5 font-display text-3xl font-bold text-[#E8EDF3]">
                  {formatCurrency(booking.total_amount)}
                </p>
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/bookings"
                className="inline-flex items-center gap-2 rounded-xl bg-[#769BCB] px-5 py-3 text-sm font-semibold text-[#101216] transition-colors hover:bg-[#89add9]"
              >
                <span>Go to My Bookings</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/"
                className="inline-flex items-center rounded-xl border border-[#292F38] bg-[#101216] px-5 py-3 text-sm font-medium text-[#E8EDF3] transition-colors hover:bg-[#292F38]"
              >
                Browse More Events
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
