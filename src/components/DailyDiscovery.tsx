import React, { useEffect, useState } from 'react';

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

  useEffect(() => {
    let active = true;
    fetch('/api/discovery?status=published')
      .then(response => response.ok ? response.json() : Promise.reject(new Error('Discovery feed unavailable')))
      .then(data => { if (active) setEvents(Array.isArray(data.events) ? data.events : []); })
      .catch(() => { if (active) setEvents([]); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#315EFB]">Updated daily · United States & Europe</p>
          <h2 className="text-2xl font-bold tracking-tight text-[#111111] mt-1">Latest event discoveries</h2>
          <p className="text-sm text-[#717171] mt-1">New official announcements, ticket on-sales and verified event changes.</p>
        </div>
        <span className="text-xs text-[#717171]">Official sources linked on every listing</span>
      </div>
      {loading ? (
        <div className="py-8 text-sm text-[#717171]">Loading the latest discoveries…</div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-[#EAEAEA] p-6 text-sm text-[#717171]">No automatically publishable discoveries yet. New listings appear here after source verification.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {events.map(event => (
            <article key={event.id} className="rounded-2xl border border-[#EAEAEA] p-5 space-y-3 bg-white">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#315EFB]">{event.category}</span>
                <span className="text-[10px] text-[#717171]">{event.change_type.replaceAll('_', ' ')}</span>
              </div>
              <h3 className="font-bold text-base text-[#111111]">{event.event_name}</h3>
              <p className="text-xs text-[#717171]">{[event.city, event.country].filter(Boolean).join(', ')}{event.venue ? ' · ' + event.venue : ''}</p>
              {(event.starts_at || event.raw_data?.event_date || event.raw_data?.event_dates?.length) && <p className="text-xs text-[#111111]">{event.starts_at ? new Date(event.starts_at).toLocaleString() : (event.raw_data?.event_date || event.raw_data?.event_dates?.join(' – '))} {event.raw_data?.local_time || event.raw_data?.event_time || ''} {event.timezone ? '· ' + event.timezone : ''}</p>}
              <p className="text-xs text-[#717171]">{event.ticket_status && event.ticket_status !== 'not_verified' ? event.ticket_status : 'Ticket status not independently verified'}</p>
              {event.relevance && <p className="text-xs text-[#717171] leading-relaxed">{event.relevance}</p>}
              <div className="pt-2 border-t border-[#EAEAEA] flex items-center justify-between gap-3">
                <span className="text-[10px] text-[#717171]">Checked {event.date_checked}</span>
                <a href={event.official_url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#315EFB] hover:underline">Official source ↗</a>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
