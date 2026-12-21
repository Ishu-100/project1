import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  MapPin,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getErrorMessage } from '../api/client';
import { fetchEventById, fetchEventSeats } from '../api/events';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import { resolveEventMedia } from '../utils/eventMedia';
import { formatCurrency, formatDateTime } from '../utils/format';

function HeroImage({ src, alt }) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className="h-full w-full bg-gradient-to-br from-[#191D23] via-[#222832] to-[#101216]"
        aria-label={alt}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className="h-full w-full object-cover opacity-50"
    />
  );
}

export default function EventOverviewPage() {
  const { eventId } = useParams();
  const navigate = useNavigate();

  const [event, setEvent] = useState(null);
  const [seats, setSeats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadEvent = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [evData, seatData] = await Promise.all([
        fetchEventById(eventId),
        fetchEventSeats(eventId),
      ]);
      setEvent(evData);
      setSeats(seatData);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load event details.'));
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    loadEvent();
  }, [loadEvent]);

  const media = useMemo(() => resolveEventMedia(event), [event]);

  const tierBreakdown = useMemo(() => {
    const map = new Map();
    for (const seat of seats) {
      const existing = map.get(seat.tier) || {
        tier: seat.tier,
        price: Number(seat.price),
        total: 0,
        available: 0,
      };
      existing.total += 1;
      if (seat.status === 'AVAILABLE') existing.available += 1;
      map.set(seat.tier, existing);
    }
    return Array.from(map.values()).sort((a, b) => a.price - b.price);
  }, [seats]);

  const startingPrice = useMemo(() => {
    if (tierBreakdown.length === 0) return null;
    return Math.min(...tierBreakdown.map((t) => t.price));
  }, [tierBreakdown]);

  if (loading) {
    return (
      <div className="bg-[#101216] text-[#E8EDF3]">
        <div className="h-[360px] animate-pulse border-b border-[#292F38] bg-[#191D23]" />
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-12">
          <div className="h-64 animate-pulse rounded-2xl bg-[#191D23] lg:col-span-7" />
          <div className="h-64 animate-pulse rounded-2xl bg-[#191D23] lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <div className="rounded-2xl border border-[#292F38] bg-[#191D23] p-10">
          <p className="font-display text-xl font-semibold text-[#E8EDF3]">
            Event Unavailable
          </p>
          <p className="mt-2 text-sm text-[#B9C1CC]">
            {error || 'The requested event could not be found.'}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Button variant="secondary" onClick={loadEvent}>
              Retry
            </Button>
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl bg-[#769BCB] px-5 py-2.5 text-sm font-semibold text-[#101216] hover:bg-[#89add9]"
            >
              Back to Events
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const {
    total_seats = 0,
    available_seats = 0,
    held_seats = 0,
    booked_seats = 0,
  } = event.seat_summary || {};
  const isCancelled = event.status !== 'ACTIVE';
  const isSoldOut = available_seats === 0;
  const canSelectSeats = !isCancelled && !isSoldOut;

  return (
    <div className="bg-[#101216] pb-24 text-[#E8EDF3] lg:pb-16">
      {/* A. CINEMATIC EVENT HERO */}
      <section className="relative overflow-hidden border-b border-[#292F38]">
        <div className="pointer-events-none absolute inset-0">
          <HeroImage src={media.image} alt={event.title} />
          <div className="absolute inset-0 bg-gradient-to-r from-[#101216] via-[#101216]/85 to-[#101216]/45" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#101216] via-transparent to-[#101216]/60" />
        </div>

        <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-20">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-[#B9C1CC] transition-colors hover:text-[#E8EDF3]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Events
          </Link>

          <div className="animate-fade-up mt-8 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge tone="accent">{media.categoryLabel}</Badge>
              {isCancelled ? (
                <Badge tone="soldout">Cancelled</Badge>
              ) : isSoldOut ? (
                <Badge tone="soldout">Sold Out</Badge>
              ) : (
                <Badge tone="available">{available_seats} seats available</Badge>
              )}
            </div>

            <h1 className="mt-4 font-display text-3xl font-bold tracking-tight text-[#E8EDF3] sm:text-5xl lg:leading-[1.08]">
              {event.title}
            </h1>

            <div className="mt-6 flex flex-wrap gap-x-8 gap-y-3 text-sm text-[#B9C1CC]">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#769BCB]" />
                <span>{formatDateTime(event.event_date)}</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#769BCB]" />
                <span>{event.venue}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* B. EVENT INFORMATION & C. BOOKING PANEL */}
      <section className="mx-auto grid max-w-6xl gap-10 px-4 pt-12 sm:px-6 lg:grid-cols-12">
        {/* Left Column: Editorial Details */}
        <div className="space-y-10 lg:col-span-7">
          {/* About the Event */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#769BCB]">
              About the Event
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold text-[#E8EDF3]">
              Experience Overview
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#B9C1CC]">
              {event.description ||
                'Join us for this live experience with interactive seat selection and instant booking confirmation.'}
            </p>
          </div>

          <div className="border-t border-[#292F38]" />

          {/* Venue & Capacity Details */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#769BCB]">
              Venue &amp; Availability
            </p>
            <dl className="mt-5 grid gap-5 sm:grid-cols-2">
              <div className="rounded-xl border border-[#292F38] bg-[#191D23] p-5">
                <dt className="text-xs uppercase tracking-wider text-[#B9C1CC]/70">Location</dt>
                <dd className="mt-1.5 font-display text-base font-semibold text-[#E8EDF3]">
                  {event.venue}
                </dd>
              </div>
              <div className="rounded-xl border border-[#292F38] bg-[#191D23] p-5">
                <dt className="text-xs uppercase tracking-wider text-[#B9C1CC]/70">Date &amp; Time</dt>
                <dd className="mt-1.5 font-display text-base font-semibold text-[#E8EDF3]">
                  {formatDateTime(event.event_date)}
                </dd>
              </div>
              <div className="rounded-xl border border-[#292F38] bg-[#191D23] p-5">
                <dt className="text-xs uppercase tracking-wider text-[#B9C1CC]/70">Category</dt>
                <dd className="mt-1.5 font-display text-base font-semibold text-[#E8EDF3]">
                  {media.categoryLabel}
                </dd>
              </div>
              <div className="rounded-xl border border-[#292F38] bg-[#191D23] p-5">
                <dt className="text-xs uppercase tracking-wider text-[#B9C1CC]/70">
                  Live Seat Status
                </dt>
                <dd className="mt-1.5 font-display text-base font-semibold text-[#E8EDF3]">
                  {available_seats} avail &bull; {held_seats} held &bull; {booked_seats} booked
                </dd>
              </div>
            </dl>
          </div>

          {/* Ticket Tiers & Pricing */}
          {tierBreakdown.length > 0 && (
            <>
              <div className="border-t border-[#292F38]" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#769BCB]">
                  Seating Tiers
                </p>
                <h2 className="mt-2 font-display text-2xl font-bold text-[#E8EDF3]">
                  Available Pricing
                </h2>
                <div className="mt-5 divide-y divide-[#292F38] overflow-hidden rounded-2xl border border-[#292F38] bg-[#191D23]">
                  {tierBreakdown.map((tier) => (
                    <div
                      key={tier.tier}
                      className="flex items-center justify-between px-5 py-4"
                    >
                      <div>
                        <p className="font-display text-base font-semibold text-[#E8EDF3]">
                          {tier.tier} Seating
                        </p>
                        <p className="mt-0.5 text-xs text-[#B9C1CC]">
                          {tier.available} of {tier.total} seats available
                        </p>
                      </div>
                      <p className="font-display text-lg font-bold text-[#E8EDF3]">
                        {formatCurrency(tier.price)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Column: Sticky Booking Summary Panel */}
        <aside className="lg:col-span-5">
          <div className="sticky top-24 rounded-2xl border border-[#292F38] bg-[#191D23] p-6 sm:p-8">
            <div className="flex items-baseline justify-between border-b border-[#292F38] pb-5">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#B9C1CC]/75">
                  {startingPrice !== null ? 'Starting From' : 'Seat Availability'}
                </p>
                <p className="mt-1 font-display text-3xl font-bold text-[#E8EDF3]">
                  {startingPrice !== null
                    ? formatCurrency(startingPrice)
                    : `${available_seats} / ${total_seats}`}
                </p>
              </div>
              <Badge tone={canSelectSeats ? 'available' : 'soldout'}>
                {isCancelled ? 'Cancelled' : isSoldOut ? 'Sold Out' : `${available_seats} left`}
              </Badge>
            </div>

            <ul className="mt-6 space-y-3.5 text-sm text-[#B9C1CC]">
              <li className="flex items-center gap-3">
                <Ticket className="h-4 w-4 shrink-0 text-[#769BCB]" />
                <span>Interactive row-by-row seat map selection</span>
              </li>
              <li className="flex items-center gap-3">
                <Clock className="h-4 w-4 shrink-0 text-[#769BCB]" />
                <span>5-minute atomic seat hold during checkout</span>
              </li>
              <li className="flex items-center gap-3">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#769BCB]" />
                <span>Instant booking reference &amp; digital receipt</span>
              </li>
            </ul>

            <div className="mt-8">
              <Button
                size="lg"
                className="w-full"
                disabled={!canSelectSeats}
                onClick={() => navigate(`/events/${event.id}/seats`)}
              >
                <span>
                  {isCancelled
                    ? 'Event Cancelled'
                    : isSoldOut
                      ? 'Sold Out'
                      : 'Select Seats'}
                </span>
                {canSelectSeats && <ArrowRight className="h-4 w-4" />}
              </Button>
            </div>
          </div>
        </aside>
      </section>

      {/* MOBILE STICKY CTA BAR */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#292F38] bg-[#101216]/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#B9C1CC]/70">
              {startingPrice !== null ? 'From' : 'Seats'}
            </p>
            <p className="font-display text-lg font-bold text-[#E8EDF3]">
              {startingPrice !== null
                ? formatCurrency(startingPrice)
                : `${available_seats} left`}
            </p>
          </div>
          <Button
            size="md"
            disabled={!canSelectSeats}
            onClick={() => navigate(`/events/${event.id}/seats`)}
          >
            <span>{canSelectSeats ? 'Select Seats' : isCancelled ? 'Cancelled' : 'Sold Out'}</span>
            {canSelectSeats && <ArrowRight className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
