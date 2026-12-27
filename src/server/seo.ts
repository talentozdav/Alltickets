const SITE_URL = 'https://alltickets.store';

type LandingPage = {
  slug: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  sections: Array<{ heading: string; body: string }>;
};

const pages: Record<string, LandingPage> = {
  'concert-tickets': {
    slug: 'concert-tickets',
    title: 'Concert Tickets | Discover Live Music & Tours | AllTickets.store',
    description: 'Discover concert tickets for live music, tours and performances across the United States, United Kingdom and Europe with AllTickets.store.',
    heading: 'Find Concert Tickets for Live Music',
    intro: 'Explore live music and concert experiences across major cities in the United States, United Kingdom and Europe. Browse event details, compare available ticket options and plan your next night out.',
    sections: [
      { heading: 'Explore concerts and live performances', body: 'Find concerts, tours and live performances in destinations including New York, Los Angeles, London, Paris and Berlin. Event availability, dates, venues and ticket options are shown on individual listings when available.' },
      { heading: 'Review event details before booking', body: 'Check the event date, venue, location, ticket type and applicable terms before you reserve. Availability and prices can change, so confirm the details displayed for your selected event before completing checkout.' },
      { heading: 'Discover more experiences', body: 'Looking for something beyond live music? Explore sports, festivals, cinema, theatre and curated VIP experiences through the AllTickets marketplace.' }
    ]
  },
  'event-tickets': {
    slug: 'event-tickets',
    title: 'Event Tickets | Discover Events Across the US & Europe | AllTickets.store',
    description: 'Discover event tickets for concerts, sports, festivals, theatre and live entertainment across the US, UK and Europe.',
    heading: 'Discover Event Tickets',
    intro: 'Explore ticketed experiences across entertainment, culture and live events. AllTickets.store brings event discovery and digital ticket management together in one marketplace.',
    sections: [
      { heading: 'Browse events by category and city', body: 'Explore concerts, sports, festivals, cinema, comedy and theatre. Discover experiences in New York, Los Angeles, London, Paris, Berlin and other destinations as listings become available.' },
      { heading: 'Make informed booking decisions', body: 'Review event descriptions, venue information, dates, ticket types and applicable policies. Always confirm the final availability and checkout details before purchasing.' },
      { heading: 'Manage your digital tickets', body: 'Use the AllTickets customer ticket area to look up orders and access eligible digital passes associated with your booking.' }
    ]
  },
  'movie-tickets': {
    slug: 'movie-tickets',
    title: 'Movie Tickets | Cinema Screenings & Premieres | AllTickets.store',
    description: 'Discover movie tickets, cinema screenings and special premiere experiences with AllTickets.store.',
    heading: 'Discover Movie Tickets & Cinema Experiences',
    intro: 'Find cinema screenings, special presentations and premiere experiences. Explore event details and available ticket options in one place.',
    sections: [
      { heading: 'Explore cinema screenings', body: 'Browse available movie and cinema experiences, including special screenings and selected premiere events. Listing details provide the venue, schedule and available ticket information.' },
      { heading: 'Choose your cinema experience', body: 'Where seating selection is offered, review the available seat map and ticket category before continuing to checkout. Screening schedules and availability are subject to change.' },
      { heading: 'Browse more live entertainment', body: 'You can also discover concerts, sports, festivals, theatre and VIP experiences on AllTickets.store.' }
    ]
  },
  'vip-experiences': {
    slug: 'vip-experiences',
    title: 'VIP Experiences & Premium Event Access | AllTickets.store',
    description: 'Explore curated VIP experiences and premium event opportunities across entertainment destinations with AllTickets.store.',
    heading: 'Explore VIP Experiences',
    intro: 'Discover curated premium experiences connected to entertainment, live events and special occasions. Review each listing carefully for the exact inclusions and request or booking process.',
    sections: [
      { heading: 'Explore premium experiences', body: 'Browse selected VIP opportunities and premium event experiences. Specific inclusions, availability, eligibility and fulfilment details are defined by each individual listing.' },
      { heading: 'Understand what is included', body: 'Before submitting a request or proceeding with a purchase, review the description, price, terms and any approval requirements displayed for that experience.' },
      { heading: 'Discover events and tickets', body: 'Explore concerts, sports, cinema, festivals and theatre for more ways to plan your next experience.' }
    ]
  },
  'celebrity-vip': {
    slug: 'celebrity-vip',
    title: 'Celebrity VIP Experiences | AllTickets.store',
    description: 'Explore celebrity-focused VIP experience listings and premium entertainment opportunities on AllTickets.store.',
    heading: 'Celebrity VIP Experiences',
    intro: 'Explore celebrity-focused premium experience listings and discover the details, availability and request requirements for each opportunity.',
    sections: [
      { heading: 'Review each experience carefully', body: 'Celebrity-related listings may have specific availability, approval, scheduling and fulfilment requirements. Read the complete listing details and terms before making a request or payment.' },
      { heading: 'Transparent listing information', body: 'Use the information shown on each listing to understand the stated inclusions, price and next steps. A listing does not imply that a celebrity has personally endorsed AllTickets or confirmed participation unless explicitly documented.' },
      { heading: 'Browse other premium events', body: 'Discover concerts, festivals, cinema, sports and other premium experiences across the marketplace.' }
    ]
  },
  'sports-tickets': {
    slug: 'sports-tickets',
    title: 'Sports Tickets | Live Sports & Events | AllTickets.store',
    description: 'Discover sports tickets and live sporting events across the United States, United Kingdom and Europe with AllTickets.store.',
    heading: 'Find Sports Tickets & Live Events',
    intro: 'Explore live sporting experiences and discover event details, venues, dates and available ticket options across major destinations.',
    sections: [
      { heading: 'Discover live sporting events', body: 'Browse available sporting events and review the competition, venue, date and ticket details on each listing.' },
      { heading: 'Plan your event visit', body: 'Check venue location, entry information, seating or ticket category and event policies before booking. Availability and prices are subject to change.' },
      { heading: 'Explore more experiences', body: 'AllTickets also features concerts, festivals, theatre, cinema and curated VIP experiences.' }
    ]
  },
  'festival-tickets': {
    slug: 'festival-tickets',
    title: 'Festival Tickets | Music & Live Festivals | AllTickets.store',
    description: 'Discover festival tickets, live music festivals and special event experiences across the US and Europe.',
    heading: 'Discover Festival Tickets',
    intro: 'Explore music festivals and live cultural events. Find event information, locations, dates and available ticket options as listings are published.',
    sections: [
      { heading: 'Explore festivals and live events', body: 'Discover festival experiences across the United States, United Kingdom and Europe. Individual listings provide the event details and available ticket options.' },
      { heading: 'Check dates, access and ticket terms', body: 'Festival schedules, age restrictions, admission rules and ticket inclusions vary by event. Review the listing and organiser terms before purchasing.' },
      { heading: 'Find more live entertainment', body: 'Browse concerts, sports, cinema, theatre and VIP experiences on AllTickets.store.' }
    ]
  },
  'theatre-tickets': {
    slug: 'theatre-tickets',
    title: 'Theatre Tickets | Live Shows & Stage Performances | AllTickets.store',
    description: 'Discover theatre tickets, stage performances, comedy and live shows with AllTickets.store.',
    heading: 'Discover Theatre Tickets & Live Shows',
    intro: 'Explore theatre performances, comedy and live stage experiences. Review show details, venues, dates and ticket options before booking.',
    sections: [
      { heading: 'Find live stage performances', body: 'Browse available theatre, comedy and stage events across selected cities. Each listing provides details about the performance and venue.' },
      { heading: 'Choose the right ticket', body: 'Review seating, ticket category, schedule, age guidance and event policies before checkout. Ticket availability and prices may change.' },
      { heading: 'Explore the wider event marketplace', body: 'Discover concerts, festivals, sports, cinema and premium VIP experiences alongside theatre.' }
    ]
  }
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char] || char);
}

export function renderSeoLandingPage(slug: string): string | null {
  const page = pages[slug];
  if (!page) return null;

  const canonical = `${SITE_URL}/${page.slug}`;
  const sections = page.sections.map((section) => `
    <section class="section">
      <h2>${escapeHtml(section.heading)}</h2>
      <p>${escapeHtml(section.body)}</p>
    </section>`).join('');

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: page.title,
    description: page.description,
    url: canonical,
    isPartOf: { '@type': 'WebSite', name: 'AllTickets.store', url: SITE_URL },
    publisher: { '@type': 'Organization', name: 'AllTickets.store', url: SITE_URL }
  };

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(page.title)}</title>
  <meta name="description" content="${escapeHtml(page.description)}">
  <meta name="robots" content="index,follow,max-image-preview:large">
  <link rel="canonical" href="${canonical}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="AllTickets.store">
  <meta property="og:title" content="${escapeHtml(page.title)}">
  <meta property="og:description" content="${escapeHtml(page.description)}">
  <meta property="og:url" content="${canonical}">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="${escapeHtml(page.title)}">
  <meta name="twitter:description" content="${escapeHtml(page.description)}">
  <script type="application/ld+json">${JSON.stringify(structuredData).replace(/</g, '\\u003c')}</script>
  <style>
    :root{font-family:Arial,Helvetica,sans-serif;color:#111;background:#fff}
    *{box-sizing:border-box}body{margin:0;line-height:1.65}
    header,main,footer{width:min(100% - 40px,1040px);margin:auto}
    header{padding:24px 0;border-bottom:1px solid #eaeaea}
    .brand{font-weight:800;font-size:22px;text-decoration:none;color:#111}
    .brand span{color:#315efb}
    main{padding:56px 0 72px}
    .eyebrow{color:#315efb;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase}
    h1{font-size:clamp(34px,6vw,56px);line-height:1.08;letter-spacing:-.04em;max-width:850px;margin:12px 0 18px}
    .intro{font-size:19px;color:#555;max-width:820px}
    .section{margin-top:38px;max-width:820px}
    h2{font-size:23px;letter-spacing:-.02em;margin-bottom:8px}
    p{color:#555}
    .links{display:flex;flex-wrap:wrap;gap:12px;margin-top:34px}
    .links a{color:#315efb;font-weight:700;text-decoration:none}
    footer{border-top:1px solid #eaeaea;padding:24px 0 40px;color:#717171;font-size:13px}
    @media(max-width:600px){main{padding:38px 0 52px}.intro{font-size:17px}}
  </style>
</head>
<body>
  <header><a class="brand" href="/">AllTickets<span>.store</span></a></header>
  <main>
    <p class="eyebrow">AllTickets.store · Discover more</p>
    <h1>${escapeHtml(page.heading)}</h1>
    <p class="intro">${escapeHtml(page.intro)}</p>
    ${sections}
    <nav class="links" aria-label="Explore AllTickets">
      <a href="/">Explore all events</a>
      <a href="/event-tickets">Event tickets</a>
      <a href="/concert-tickets">Concert tickets</a>
      <a href="/sports-tickets">Sports tickets</a>
      <a href="/vip-experiences">VIP experiences</a>
    </nav>
  </main>
  <footer>© ${new Date().getFullYear()} AllTickets.store · Every experience. One destination.</footer>
</body>
</html>`;
}
