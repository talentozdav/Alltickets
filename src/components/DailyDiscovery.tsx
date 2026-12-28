import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';

type DiscoveryEvent = {
  id: string;
  event_name: string;
  category: string;
  city?: string | null;
  country?: string | null;
  venue?: string | null;
  starts_at?: string | null;
  timezone?: string | null;
  ticket_status?: string | null;
  official_url: string;
  date_checked: string;
  relevance?: string | null;
  change_type: string;
  raw_data?: { event_date?: string; event_dates?: string[]; event_time?: string; local_time?: string };
};

export function DailyDiscovery() {
  const [events, setEvents] = useState<DiscoveryEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');

  const loadEvents = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/discovery?status=published', { cache: 'no-store' });
      if (!response.ok) throw new Error('Discovery feed unavailable');
      const data = await response.json();
      setEvents(Array.isArray(data.events) ? data.events : []);
    } catch {
      setError('Event discoveries are temporarily unavailable. Please try again shortly.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadEvents(); }, []);

  const categories = useMemo(
    () => Array.from(new Set(events.map(event => event.category).filter(Boolean))).sort(),
    [events]
  );
  const visibleEvents = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return events.filter(event => {
      const matchesCategory = category === 'all' || event.category === category;
      const searchable = [event.event_name, event.category, event.city, event.country, event.venue, event.relevance]
        .filter(Boolean).join(' ').toLowerCase();
      return matchesCategory && (!normalized || searchable.includes(normalized));
    });
  }, [events, query, category]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#315EFB]">Updated daily · United States & Europe</p>
          <h2 className="text-2xl font-bold tracking-tight text-[#111111] mt-1">Explore more events</h2>
          <p className="text-sm text-[#717171] mt-1">Concerts, sports, theatre, festivals, comedy and premium experiences from official and authorised sources.</p>
        </div>
        <button onClick={loadEvents} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#EAEAEA] px-3 py-2 text-xs font-semibold text-[#111111] hover:border-[#315EFB] disabled:opacity-50">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''}/> Refresh listings
        </button>
      </div>

      <div className="grid gap-2 sm:grid-cols-[1fr_220px]">
        <label className="flex items-center gap-2 rounded-xl border border-[#EAEAEA] px-3 py-2.5">
          <Search size={15} className="text-[#717171]"/>
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search events, artists, teams, cities or venues" className="w-full text-sm outline-none"/>
        </label>
        <select value={category} onChange={event => setCategory(event.target.value)} className="rounded-xl border border-[#EAEAEA] bg-white px-3 py-2.5 text-sm">
          <option value="all">All categories</option>
          {categories.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="py-8 text-sm text-[#717171]">Loading event listings…</div>
      ) : error ? (
        <div className="rounded-2xl border border-[#EAEAEA] p-6 text-sm text-[#717171]">{error}</div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-[#EAEAEA] p-6 text-sm text-[#717171]">New listings appear here after official-source verification and, where required, administrator approval.</div>
      ) : visibleEvents.length === 0 ? (
        <div className="rounded-2xl border border-[#EAEAEA] p-6 text-sm text-[#717171]">No listings match those filters. Try another category or search.</div>
      ) : (
        <>
          <p className="text-xs text-[#717171]">{visibleEvents.length.toLocaleString()} listings · Showing independently sourced events, not copied third-party inventory.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {visibleEvents.map(event => (
              <article key={event.id} className="rounded-2xl border border-[#EAEAEA] p-5 space-y-3 bg-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#315EFB]">{event.category}</span>
                  <span className="text-[10px] text-[#717171]">{(event.change_type || 'listing').replaceAll('_', ' ')}</span>
                </div>
                <h3 className="font-bold text-base text-[#111111]">{event.event_name}</h3>
                <p className="text-xs text-[#717171]">{[event.city, event.country].filter(Boolean).join(', ')}{event.venue ? ' · ' + event.venue : ''}</p>
                {(event.starts_at || event.raw_data?.event_date || event.raw_data?.event_dates?.length) && (
                  <p className="text-xs text-[#111111]">{event.starts_at ? new Date(event.starts_at).toLocaleString() : (event.raw_data?.event_date || event.raw_data?.event_dates?.join(' – '))} {event.raw_data?.local_time || event.raw_data?.event_time || ''} {event.timezone ? '· ' + event.timezone : ''}</p>
                )}
                <p className="text-xs text-[#717171]">{event.ticket_status && event.ticket_status !== 'not_verified' ? event.ticket_status : 'Ticket availability not independently verified'}</p>
                {event.relevance && <p className="text-xs text-[#717171] leading-relaxed">{event.relevance}</p>}
                <div className="pt-2 border-t border-[#EAEAEA] flex items-center justify-between gap-3">
                  <span className="text-[10px] text-[#717171]">Checked {event.date_checked}</span>
                  <a href={event.official_url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#315EFB] hover:underline">Official source ↗</a>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
