export const EVENT_CATEGORIES = [
  { id: 'ALL', label: 'All Experiences' },
  { id: 'MUSIC', label: 'Concerts & Festivals' },
  { id: 'CONFERENCE', label: 'Conferences & Tech' },
  { id: 'THEATRE', label: 'Theatre & Arts' },
  { id: 'COMEDY', label: 'Comedy & Live' },
];

export function resolveEventMedia(event) {
  const haystack = `${event?.title || ''} ${event?.description || ''} ${event?.venue || ''}`.toLowerCase();

  if (
    haystack.includes('summit') ||
    haystack.includes('tech') ||
    haystack.includes('conference') ||
    haystack.includes('talk') ||
    haystack.includes('architecture')
  ) {
    return {
      categoryId: 'CONFERENCE',
      categoryLabel: 'Conference & Tech',
      image: '/images/event-conference.jpg',
    };
  }

  if (
    haystack.includes('comedy') ||
    haystack.includes('standup') ||
    haystack.includes('stand-up') ||
    haystack.includes('lounge')
  ) {
    return {
      categoryId: 'COMEDY',
      categoryLabel: 'Comedy & Live',
      image: '/images/event-comedy.jpg',
    };
  }

  if (
    haystack.includes('theatre') ||
    haystack.includes('theater') ||
    haystack.includes('opera') ||
    haystack.includes('ballet') ||
    haystack.includes('symphony') ||
    haystack.includes('play')
  ) {
    return {
      categoryId: 'THEATRE',
      categoryLabel: 'Theatre & Arts',
      image: '/images/hero-theatre.jpg',
    };
  }

  return {
    categoryId: 'MUSIC',
    categoryLabel: 'Concert & Festival',
    image: '/images/hero-concert.jpg',
  };
}
