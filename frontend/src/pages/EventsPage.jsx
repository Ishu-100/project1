import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Clock,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { getErrorMessage } from '../api/client';
import { fetchEvents, fetchEventSeats } from '../api/events';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import { EVENT_CATEGORIES, resolveEventMedia } from '../utils/eventMedia';
import { formatCurrency, formatDateTime } from '../utils/format';

function EventImage({ src, alt, className = '' }) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`bg-gradient-to-br from-[#191D23] via-[#222832] to-[#101216] ${className}`}
        aria-label={alt}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export default function EventsPage() {
  const [events, setEvents] = useState([]);
  const [startingPrices, setStartingPrices] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const loadEvents = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchEvents();
      setEvents(data);

      // Fetch real minimum seat price per event from backend seat layouts
      const priceEntries = await Promise.all(
        data.map(async (ev) => {
          try {
            const seats = await fetchEventSeats(ev.id);
            if (!seats || seats.length === 0) return [ev.id, null];
            const minPrice = Math.min(...seats.map((s) => Number(s.price)));
            return [ev.id, minPrice];
          } catch {
            return [ev.id, null];
          }
        })
      );
      setStartingPrices(Object.fromEntries(priceEntries));
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load upcoming events.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEvents();
  }, []);

  const enrichedEvents = useMemo(
    () =>
      events.map((ev) => ({
        ...ev,
        media: resolveEventMedia(ev),
        startingPrice: startingPrices[ev.id] ?? null,
      })),
    [events, startingPrices]
  );

  const filteredEvents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return enrichedEvents.filter((ev) => {
      const matchesQuery =
        !query ||
        ev.title.toLowerCase().includes(query) ||
        ev.venue.toLowerCase().includes(query) ||
        (ev.description || '').toLowerCase().includes(query);

      const matchesCategory =
        categoryFilter === 'ALL' || ev.media.categoryId === categoryFilter;

      const available = ev.seat_summary?.available_seats ?? 0;
      const matchesAvailability = !onlyAvailable || available > 0;

      return matchesQuery && matchesCategory && matchesAvailability;
    });
  }, [enrichedEvents, search, categoryFilter, onlyAvailable]);

  const featuredEvent =
    !search && categoryFilter === 'ALL' && !onlyAvailable && filteredEvents.length > 0
      ? filteredEvents[0]
      : null;

  const gridEvents = featuredEvent ? filteredEvents.slice(1) : filteredEvents;

  const scrollToCatalog = () => {
    document.getElementById('events-catalog')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="bg-[#101216] text-[#E8EDF3]">
      {/* CINEMATIC MIXED-EXPERIENCES HERO */}
      <section className="relative overflow-hidden border-b border-[#292F38]">
        {/* Atmospheric full-bleed stage backdrop */}
        <div className="pointer-events-none absolute inset-0">
          <EventImage
            src="/images/hero-concert.jpg"
            alt="Atmospheric live stage lighting"
            className="h-full w-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#101216] via-[#101216]/88 to-[#101216]/65" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#101216] via-transparent to-[#101216]/60" />
        </div>

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-12">
          {/* Editorial Copy */}
          <div className="animate-fade-up space-y-6 lg:col-span-6">
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#769BCB]">
              <Sparkles className="h-3.5 w-3.5" />
              Music &bull; Festivals &bull; Theatre &bull; Comedy
            </p>

            <h1 className="font-display text-4xl font-bold tracking-tight text-[#E8EDF3] sm:text-5xl lg:text-6xl lg:leading-[1.06]">
              Every stage.
              <span className="block text-[#769BCB]">Every seat, yours.</span>
            </h1>

            <p className="max-w-lg text-base leading-relaxed text-[#B9C1CC] sm:text-lg">
              Discover flagship concerts, contemporary theatre, comedy nights, and tech summits.
              Reserve exact seats with real-time availability and instant confirmation.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button size="lg" onClick={scrollToCatalog}>
                <span>Explore Events</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Link
                to="/bookings"
                className="inline-flex items-center gap-2 rounded-xl border border-[#292F38] bg-[#191D23]/90 px-5 py-3.5 text-sm font-medium text-[#E8EDF3] transition-colors hover:border-[#3d4654] hover:bg-[#292F38]"
              >
                <Ticket className="h-4 w-4 text-[#769BCB]" />
                <span>My Bookings</span>
              </Link>
            </div>
          </div>

          {/* Mixed-Experiences Editorial Collage */}
          <div className="animate-fade-up-delay grid grid-cols-2 gap-4 lg:col-span-6">
            <div className="group relative col-span-2 overflow-hidden rounded-2xl border border-[#292F38] bg-[#191D23] sm:col-span-1 sm:row-span-2">
              <EventImage
                src="/images/hero-concert.jpg"
                alt="Concerts and festivals"
                className="h-56 w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] sm:h-full"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#101216]/90 via-[#101216]/20 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#769BCB]">
                  Live Sound
                </p>
                <p className="mt-0.5 font-display text-base font-semibold text-[#E8EDF3]">
                  Concerts &amp; Festivals
                </p>
              </div>
            </div>

            <div className="group relative overflow-hidden rounded-2xl border border-[#292F38] bg-[#191D23]">
              <EventImage
                src="/images/hero-theatre.jpg"
                alt="Theatre and performing arts"
                className="h-40 w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] sm:h-44"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#101216]/90 via-[#101216]/20 to-transparent" />
              <div className="absolute bottom-3.5 left-4 right-4">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-[#769BCB]">
                  Stagecraft
                </p>
                <p className="mt-0.5 font-display text-sm font-semibold text-[#E8EDF3]">
                  Theatre &amp; Arts
                </p>
              </div>
            </div>

            <div className="group relative overflow-hidden rounded-2xl border border-[#292F38] bg-[#191D23]">
              <EventImage
                src="/images/event-comedy.jpg"
                alt="Comedy and intimate live lounges"
                className="h-40 w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] sm:h-44"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#101216]/90 via-[#101216]/20 to-transparent" />
              <div className="absolute bottom-3.5 left-4 right-4">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-[#769BCB]">
                  After Hours
                </p>
                <p className="mt-0.5 font-display text-sm font-semibold text-[#E8EDF3]">
                  Comedy &amp; Live
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SEARCH & CATEGORY DISCOVERY */}
      <section id="events-catalog" className="mx-auto max-w-6xl px-4 pt-14 pb-8 sm:px-6">
        <div className="flex flex-col gap-6 border-b border-[#292F38] pb-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#769BCB]">
                Curated Calendar
              </p>
              <h2 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#E8EDF3]">
                Discover Live Events
              </h2>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#B9C1CC]/60" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search events or venues..."
                  aria-label="Search events"
                  className="w-full rounded-xl border border-[#292F38] bg-[#191D23] py-2.5 pl-10 pr-4 text-sm text-[#E8EDF3] placeholder-[#B9C1CC]/55 transition-colors focus:border-[#769BCB] focus:outline-none focus:ring-2 focus:ring-[#769BCB]/25 sm:w-72"
                />
              </div>

              <button
                type="button"
                onClick={() => setOnlyAvailable((v) => !v)}
                className={`rounded-xl border px-4 py-2.5 text-xs font-medium transition-colors ${
                  onlyAvailable
                    ? 'border-[#769BCB]/50 bg-[#769BCB]/15 text-[#E8EDF3]'
                    : 'border-[#292F38] bg-[#191D23] text-[#B9C1CC] hover:text-[#E8EDF3]'
                }`}
              >
                {onlyAvailable ? 'Showing Available Only' : 'Available Seats Only'}
              </button>
            </div>
          </div>

          {/* Category Filter Strip */}
          <div className="flex flex-wrap gap-2">
            {EVENT_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
                  categoryFilter === cat.id
                    ? 'bg-[#769BCB] text-[#101216]'
                    : 'border border-[#292F38] bg-[#191D23] text-[#B9C1CC] hover:border-[#3c4552] hover:text-[#E8EDF3]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* LOADING / ERROR / EMPTY */}
        {loading ? (
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-96 animate-pulse rounded-2xl border border-[#292F38] bg-[#191D23]"
              />
            ))}
          </div>
        ) : error ? (
          <div className="mt-10 rounded-2xl border border-[#292F38] bg-[#191D23] p-10 text-center">
            <p className="text-sm font-medium text-rose-300">{error}</p>
            <Button variant="secondary" size="sm" onClick={loadEvents} className="mt-4">
              Retry Loading Events
            </Button>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-[#292F38] bg-[#191D23]/50 p-12 text-center">
            <p className="font-display text-lg font-semibold text-[#E8EDF3]">
              No matching events found
            </p>
            <p className="mt-1.5 text-sm text-[#B9C1CC]">
              Try clearing your search or selecting All Experiences.
            </p>
            {(search || categoryFilter !== 'ALL' || onlyAvailable) && (
              <Button
                variant="ghost"
                size="sm"
                className="mt-5"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('ALL');
                  setOnlyAvailable(false);
                }}
              >
                Reset Filters
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* FEATURED EVENT SPOTLIGHT */}
            {featuredEvent && (
              <div className="mt-10">
                <p className="mb-4 text-xs font-semibold uppercase tracking-[0.18em] text-[#B9C1CC]/70">
                  Featured Experience
                </p>
                <div className="group grid overflow-hidden rounded-2xl border border-[#292F38] bg-[#191D23] transition-colors hover:border-[#3c4552] lg:grid-cols-12">
                  <div className="relative overflow-hidden lg:col-span-7">
                    <EventImage
                      src={featuredEvent.media.image}
                      alt={featuredEvent.title}
                      className="h-64 w-full object-cover transition-transform duration-700 group-hover:scale-[1.03] sm:h-80 lg:h-full"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#191D23] via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#191D23]" />
                  </div>

                  <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="accent">{featuredEvent.media.categoryLabel}</Badge>
                        <Badge
                          tone={
                            featuredEvent.seat_summary.available_seats === 0
                              ? 'soldout'
                              : 'available'
                          }
                        >
                          {featuredEvent.seat_summary.available_seats === 0
                            ? 'Sold Out'
                            : `${featuredEvent.seat_summary.available_seats} seats left`}
                        </Badge>
                      </div>

                      <h3 className="mt-4 font-display text-2xl font-bold tracking-tight text-[#E8EDF3] sm:text-3xl">
                        {featuredEvent.title}
                      </h3>
                      <p className="mt-3 text-sm leading-relaxed text-[#B9C1CC]">
                        {featuredEvent.description ||
                          'Experience this live event with interactive seat selection.'}
                      </p>

                      <dl className="mt-6 space-y-2.5 text-sm text-[#B9C1CC]">
                        <div className="flex items-center gap-2.5">
                          <Calendar className="h-4 w-4 shrink-0 text-[#769BCB]" />
                          <dd>{formatDateTime(featuredEvent.event_date)}</dd>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <MapPin className="h-4 w-4 shrink-0 text-[#769BCB]" />
                          <dd>{featuredEvent.venue}</dd>
                        </div>
                      </dl>
                    </div>

                    <div className="mt-8 flex items-center justify-between border-t border-[#292F38] pt-6">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-[#B9C1CC]/70">
                          {featuredEvent.startingPrice !== null ? 'Starting From' : 'Availability'}
                        </p>
                        <p className="font-display text-xl font-bold text-[#E8EDF3]">
                          {featuredEvent.startingPrice !== null
                            ? formatCurrency(featuredEvent.startingPrice)
                            : `${featuredEvent.seat_summary.available_seats} / ${featuredEvent.seat_summary.total_seats}`}
                        </p>
                      </div>

                      <Link
                        to={`/events/${featuredEvent.id}`}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#769BCB] px-5 py-3 text-sm font-semibold text-[#101216] transition-colors hover:bg-[#89add9]"
                      >
                        <span>Reserve Seats</span>
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* UPCOMING EVENTS GRID */}
            {gridEvents.length > 0 && (
              <div className="mt-12">
                {featuredEvent && (
                  <p className="mb-5 text-xs font-semibold uppercase tracking-[0.18em] text-[#B9C1CC]/70">
                    More Upcoming Events
                  </p>
                )}
                <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
                  {gridEvents.map((ev) => {
                    const { available_seats = 0, total_seats = 0 } = ev.seat_summary || {};
                    const isSoldOut = available_seats === 0;

                    return (
                      <article
                        key={ev.id}
                        className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#292F38] bg-[#191D23] transition-all duration-300 hover:border-[#3c4552] hover:shadow-2xl hover:shadow-black/40"
                      >
                        <div>
                          <div className="relative aspect-[16/10] overflow-hidden bg-[#14181e]">
                            <EventImage
                              src={ev.media.image}
                              alt={ev.title}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#191D23] via-[#191D23]/15 to-transparent" />
                            <div className="absolute left-4 top-4 flex flex-wrap gap-2">
                              <Badge tone="neutral">{ev.media.categoryLabel}</Badge>
                              <Badge tone={isSoldOut ? 'soldout' : 'available'}>
                                {isSoldOut ? 'Sold Out' : `${available_seats} left`}
                              </Badge>
                            </div>
                          </div>

                          <div className="p-6 pt-3">
                            <h3 className="font-display text-xl font-bold tracking-tight text-[#E8EDF3]">
                              {ev.title}
                            </h3>
                            <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#B9C1CC]">
                              {ev.description || 'Live event with interactive seat selection.'}
                            </p>

                            <dl className="mt-5 space-y-2 text-xs text-[#B9C1CC]">
                              <div className="flex items-center gap-2">
                                <Calendar className="h-3.5 w-3.5 shrink-0 text-[#769BCB]" />
                                <dd>{formatDateTime(ev.event_date)}</dd>
                              </div>
                              <div className="flex items-center gap-2">
                                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#769BCB]" />
                                <dd className="truncate">{ev.venue}</dd>
                              </div>
                            </dl>
                          </div>
                        </div>

                        <div className="flex items-center justify-between border-t border-[#292F38] px-6 py-4">
                          <div>
                            <p className="text-[11px] uppercase tracking-wider text-[#B9C1CC]/65">
                              {ev.startingPrice !== null ? 'From' : 'Seats'}
                            </p>
                            <p className="font-display text-base font-bold text-[#E8EDF3]">
                              {ev.startingPrice !== null
                                ? formatCurrency(ev.startingPrice)
                                : `${available_seats} / ${total_seats}`}
                            </p>
                          </div>

                          <Link
                            to={`/events/${ev.id}`}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#292F38] px-4 py-2 text-xs font-semibold text-[#E8EDF3] transition-colors hover:bg-[#769BCB] hover:text-[#101216]"
                          >
                            <span>Event Details</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* EDITORIAL PLATFORM GUARANTEES BAND */}
      <section className="mt-10 border-t border-[#292F38] bg-[#14171c]">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 md:grid-cols-3">
          <div className="space-y-2">
            <Ticket className="h-5 w-5 text-[#769BCB]" />
            <h3 className="font-display text-base font-semibold text-[#E8EDF3]">
              Interactive Seat Maps
            </h3>
            <p className="text-sm leading-relaxed text-[#B9C1CC]">
              Inspect live availability across VIP and standard tiers before locking in your seats.
            </p>
          </div>
          <div className="space-y-2">
            <Clock className="h-5 w-5 text-[#769BCB]" />
            <h3 className="font-display text-base font-semibold text-[#E8EDF3]">
              5-Minute Atomic Holds
            </h3>
            <p className="text-sm leading-relaxed text-[#B9C1CC]">
              Selected seats are exclusively held in PostgreSQL while you complete your checkout.
            </p>
          </div>
          <div className="space-y-2">
            <ShieldCheck className="h-5 w-5 text-[#769BCB]" />
            <h3 className="font-display text-base font-semibold text-[#E8EDF3]">
              Verified Booking Receipts
            </h3>
            <p className="text-sm leading-relaxed text-[#B9C1CC]">
              Receive an instant unique booking reference and full seat receipt in your history.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
