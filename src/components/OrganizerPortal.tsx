import React, { useState, useEffect } from 'react';
import {
  Briefcase,
  TrendingUp,
  DollarSign,
  Ticket,
  Calendar,
  Users,
  Plus,
  X,
  Download,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle
} from 'lucide-react';
import { OrganizerDashboardStats, EventItem, EventCategory, Venue, CurrencyCode } from '../types';
import { api } from '../lib/api';
import { formatPrice, formatDate } from '../lib/formatters';

interface OrganizerPortalProps {
  categories: EventCategory[];
  venues: Venue[];
  currency: CurrencyCode;
}

export const OrganizerPortal: React.FC<OrganizerPortalProps> = ({ categories, venues, currency }) => {
  const [stats, setStats] = useState<OrganizerDashboardStats | null>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [attendees, setAttendees] = useState<any[]>([]);
  const [attendeeSearch, setAttendeeSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'events' | 'attendees' | 'payouts'>('overview');

  // New Event Form State
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventCategoryId, setNewEventCategoryId] = useState(categories[0]?.id || '');
  const [newEventVenueId, setNewEventVenueId] = useState(venues[0]?.id || '');
  const [newEventPerformer, setNewEventPerformer] = useState('');
  const [newEventStartTime, setNewEventStartTime] = useState('2027-02-20T19:30');
  const [newEventDesc, setNewEventDesc] = useState('');
  const [tier1Name, setTier1Name] = useState('General Admission');
  const [tier1Price, setTier1Price] = useState('65');
  const [tier1Capacity, setTier1Capacity] = useState('500');
  const [tier2Name, setTier2Name] = useState('VIP Priority Access');
  const [tier2Price, setTier2Price] = useState('140');
  const [tier2Capacity, setTier2Capacity] = useState('100');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [s, evts, atts] = await Promise.all([
        api.getOrganizerStats(),
        api.getOrganizerEvents(),
        api.getOrganizerAttendees(),
      ]);
      setStats(s);
      setEvents(evts);
      setAttendees(atts);
    } catch (err) {
      console.error('Failed to load organizer dashboard data', err);
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const payload = {
        title: newEventTitle,
        categoryId: newEventCategoryId,
        venueId: newEventVenueId,
        performer: newEventPerformer,
        startTime: new Date(newEventStartTime).toISOString(),
        description: newEventDesc || 'Live experience presented by Vanguard Live Global.',
        shortDescription: 'Experience world-class live performance.',
        currency: 'USD',
        ticketTypes: [
          {
            name: tier1Name,
            priceCents: Math.round(parseFloat(tier1Price || '0') * 100),
            totalInventory: parseInt(tier1Capacity, 10) || 100,
          },
          {
            name: tier2Name,
            priceCents: Math.round(parseFloat(tier2Price || '0') * 100),
            totalInventory: parseInt(tier2Capacity, 10) || 50,
          },
        ],
      };

      await api.createOrganizerEvent(payload);
      setSuccessMsg('Event submitted successfully for review and publication!');
      setShowCreateModal(false);
      // Reset form
      setNewEventTitle('');
      setNewEventPerformer('');
      loadData();
      setTimeout(() => setSuccessMsg(null), 5000);
    } catch (err: any) {
      alert(err.message || 'Failed to create event');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExportCSV = () => {
    if (attendees.length === 0) return;
    const headers = 'Ticket Number,Event,Tier,Holder Name,Email,Seat,Status,Issued Date\n';
    const rows = attendees.map(a => 
      `"${a.ticketNumber}","${a.eventTitle}","${a.tier}","${a.holderName}","${a.holderEmail}","${a.seatInfo || 'GA'}","${a.status}","${a.issuedAt}"`
    ).join('\n');

    const blob = new Blob([headers + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `alltickets_attendees_${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredAttendees = attendees.filter(a =>
    a.holderName?.toLowerCase().includes(attendeeSearch.toLowerCase()) ||
    a.holderEmail?.toLowerCase().includes(attendeeSearch.toLowerCase()) ||
    a.ticketNumber?.toLowerCase().includes(attendeeSearch.toLowerCase()) ||
    a.eventTitle?.toLowerCase().includes(attendeeSearch.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#EAEAEA]">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-blue-50 text-blue-600 rounded-lg">
              <Briefcase className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#111111]">
              Organizer Workspace
            </h1>
          </div>
          <p className="text-xs text-[#717171] mt-1">
            Vanguard Live Global · Verified International Partner · Stripe Settlement ID: acct_1N9xLiveUnited01
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-1.5 py-2.5 px-4 bg-[#315EFB] hover:bg-[#254bd6] text-white text-xs font-semibold rounded-xl transition-colors shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Create New Event</span>
        </button>
      </div>

      {successMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs text-emerald-900 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Navigation Tabs (Single-Line segmented control) */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-md">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'overview' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Overview & Metrics
        </button>
        <button
          onClick={() => setActiveTab('events')}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'events' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Events ({events.length})
        </button>
        <button
          onClick={() => setActiveTab('attendees')}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'attendees' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Attendees ({attendees.length})
        </button>
        <button
          onClick={() => setActiveTab('payouts')}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'payouts' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Payouts & Banking
        </button>
      </div>

      {/* TAB 1: OVERVIEW & METRICS */}
      {activeTab === 'overview' && stats && (
        <div className="space-y-8">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 bg-white border border-[#EAEAEA] rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold">Gross Sales</span>
              <p className="text-2xl font-bold font-mono text-[#111111] tabular-nums">
                {formatPrice(stats.totalRevenueCents, currency)}
              </p>
              <span className="text-[11px] text-[#717171]">Across all published events</span>
            </div>

            <div className="p-5 bg-white border border-[#EAEAEA] rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold">Net Settlement</span>
              <p className="text-2xl font-bold font-mono text-emerald-600 tabular-nums">
                {formatPrice(stats.netEarningsCents, currency)}
              </p>
              <span className="text-[11px] text-[#717171]">After platform fees</span>
            </div>

            <div className="p-5 bg-white border border-[#EAEAEA] rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold">Tickets Sold</span>
              <p className="text-2xl font-bold font-mono text-[#111111] tabular-nums">
                {stats.ticketsSold.toLocaleString()}
              </p>
              <span className="text-[11px] text-[#717171]">{stats.ticketsRemaining.toLocaleString()} remaining in inventory</span>
            </div>

            <div className="p-5 bg-white border border-[#EAEAEA] rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold">Active Listings</span>
              <p className="text-2xl font-bold font-mono text-[#315EFB] tabular-nums">
                {stats.activeEventsCount}
              </p>
              <span className="text-[11px] text-[#717171]">Open for checkout</span>
            </div>
          </div>

          {/* Sales Performance Chart / Table */}
          <div className="bg-white border border-[#EAEAEA] rounded-xl p-6 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-[#111111]">Daily Gross Revenue (Past 7 Days)</h3>
            <div className="grid grid-cols-7 gap-2 pt-4 items-end h-44 border-b border-[#EAEAEA] pb-2">
              {stats.recentSales.map((item, idx) => {
                const maxRevenue = Math.max(...stats.recentSales.map(s => s.revenueCents), 1);
                const heightPercent = Math.max(12, Math.round((item.revenueCents / maxRevenue) * 100));
                return (
                  <div key={idx} className="flex flex-col items-center gap-2 h-full justify-end">
                    <span className="text-[10px] font-mono font-medium text-[#717171] tabular-nums">
                      {formatPrice(item.revenueCents, currency)}
                    </span>
                    <div
                      style={{ height: `${heightPercent}%` }}
                      className="w-full max-w-[48px] bg-[#315EFB] rounded-t-sm transition-all duration-300 hover:bg-[#254bd6]"
                      title={`${item.date}: ${formatPrice(item.revenueCents, currency)} (${item.ticketsSold} tickets)`}
                    />
                    <span className="text-[10px] text-[#717171] font-mono">
                      {item.date.split('-').slice(1).join('/')}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EVENTS MANAGEMENT */}
      {activeTab === 'events' && (
        <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden shadow-xs">
          <div className="p-5 border-b border-[#EAEAEA] flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#111111]">Managed Event Catalog</h3>
            <span className="text-xs text-[#717171]">{events.length} listings</span>
          </div>

          <div className="divide-y divide-[#EAEAEA]">
            {events.map(event => (
              <div key={event.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50 transition-colors">
                <div className="flex items-center gap-4">
                  <img
                    src={event.imageUrl}
                    alt={event.title}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-lg object-cover bg-slate-100 shrink-0"
                  />
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#717171]">
                      <span>{event.categoryName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{event.venue.name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDate(event.startTime)}</span>
                    </div>
                    <h4 className="text-sm font-bold text-[#111111] mt-0.5">{event.title}</h4>
                    <div className="flex items-center gap-3 text-xs text-[#717171] mt-1 font-mono">
                      <span>Status: <strong className="capitalize text-[#111111]">{event.status.replace('_', ' ')}</strong></span>
                      <span>Tiers: {event.ticketTypes.length}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-mono font-semibold text-[#111111] tabular-nums">
                    From {formatPrice(event.startingPriceCents, event.currency)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: ATTENDEE ROSTER */}
      {activeTab === 'attendees' && (
        <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden shadow-xs space-y-4 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#717171]" />
              <input
                type="text"
                placeholder="Search by name, email, or ticket #"
                value={attendeeSearch}
                onChange={(e) => setAttendeeSearch(e.target.value)}
                className="w-full text-xs pl-9 pr-3 py-2 border border-[#EAEAEA] rounded-lg focus:outline-hidden focus:border-[#315EFB]"
              />
            </div>

            <button
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 py-2 px-3 text-xs font-semibold bg-white border border-[#EAEAEA] hover:border-slate-300 rounded-lg text-[#111111] transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#717171]" />
              <span>Export CSV</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#EAEAEA] text-[#717171]">
                  <th className="py-2.5 font-semibold">Ticket #</th>
                  <th className="py-2.5 font-semibold">Event</th>
                  <th className="py-2.5 font-semibold">Tier</th>
                  <th className="py-2.5 font-semibold">Attendee Name</th>
                  <th className="py-2.5 font-semibold">Email</th>
                  <th className="py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAttendees.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#717171]">
                      No attendees match your query.
                    </td>
                  </tr>
                ) : (
                  filteredAttendees.map((att, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 font-mono font-bold text-[#111111]">{att.ticketNumber}</td>
                      <td className="py-2.5 text-[#111111] max-w-xs truncate">{att.eventTitle}</td>
                      <td className="py-2.5 text-[#717171]">{att.tier}</td>
                      <td className="py-2.5 font-medium text-[#111111]">{att.holderName}</td>
                      <td className="py-2.5 text-[#717171]">{att.holderEmail}</td>
                      <td className="py-2.5">
                        <span className={`capitalize font-semibold ${
                          att.status === 'checked_in' ? 'text-blue-600' :
                          att.status === 'valid' ? 'text-emerald-600' : 'text-red-600'
                        }`}>
                          {att.status.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: PAYOUTS & STRIPE SETTLEMENT */}
      {activeTab === 'payouts' && stats && (
        <div className="bg-white border border-[#EAEAEA] rounded-xl p-6 shadow-xs space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-[#EAEAEA]">
            <div>
              <h3 className="text-base font-bold text-[#111111]">Stripe Connect Settlement</h3>
              <p className="text-xs text-[#717171]">Automated rolling 48-hour marketplace payouts to connected business IBAN</p>
            </div>
            <span className="py-1 px-3 bg-emerald-50 text-emerald-700 text-xs font-semibold rounded-md border border-emerald-200">
              Verified Payout Account
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-slate-50 border border-slate-100 rounded-xl space-y-1 text-xs">
              <span className="text-[#717171] uppercase tracking-wider font-semibold block">Pending Transfer</span>
              <p className="text-xl font-bold font-mono text-[#111111] tabular-nums">
                {formatPrice(stats.pendingPayoutsCents, currency)}
              </p>
              <p className="text-[#717171]">Scheduled for automatic deposit on Dec 2, 2026</p>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-100 rounded-xl space-y-1 text-xs">
              <span className="text-[#717171] uppercase tracking-wider font-semibold block">Lifetime Transferred</span>
              <p className="text-xl font-bold font-mono text-emerald-600 tabular-nums">
                {formatPrice(stats.completedPayoutsCents, currency)}
              </p>
              <p className="text-[#717171]">All historical payouts cleared with zero disputes</p>
            </div>
          </div>
        </div>
      )}

      {/* CREATE EVENT MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full border border-[#EAEAEA] shadow-2xl overflow-hidden my-8 p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAEAEA]">
              <h3 className="text-base font-bold text-[#111111]">Publish New Live Event</h3>
              <button onClick={() => setShowCreateModal(false)} className="text-[#717171] hover:text-[#111111]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateEvent} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold text-[#111111] block mb-1">Event Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Neon Horizon Tour 2027"
                  value={newEventTitle}
                  onChange={(e) => setNewEventTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg focus:outline-hidden focus:border-[#315EFB]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-[#111111] block mb-1">Category</label>
                  <select
                    value={newEventCategoryId}
                    onChange={(e) => setNewEventCategoryId(e.target.value)}
                    className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg bg-white"
                  >
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-[#111111] block mb-1">Venue</label>
                  <select
                    value={newEventVenueId}
                    onChange={(e) => setNewEventVenueId(e.target.value)}
                    className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg bg-white"
                  >
                    {venues.map(v => (
                      <option key={v.id} value={v.id}>{v.name} ({v.city})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-[#111111] block mb-1">Headline Artist / Performer</label>
                  <input
                    type="text"
                    placeholder="e.g. Solar Plexus Ensemble"
                    value={newEventPerformer}
                    onChange={(e) => setNewEventPerformer(e.target.value)}
                    className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#111111] block mb-1">Event Date & Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={newEventStartTime}
                    onChange={(e) => setNewEventStartTime(e.target.value)}
                    className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg"
                  />
                </div>
              </div>

              {/* Ticket Tiers */}
              <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl space-y-3">
                <span className="font-bold text-[#111111] block uppercase tracking-wider text-[11px]">
                  Configure Ticket Tiers
                </span>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Tier 1 Name"
                    value={tier1Name}
                    onChange={(e) => setTier1Name(e.target.value)}
                    className="px-2.5 py-1.5 border border-[#EAEAEA] rounded-lg bg-white"
                  />
                  <input
                    type="number"
                    placeholder="Price ($)"
                    value={tier1Price}
                    onChange={(e) => setTier1Price(e.target.value)}
                    className="px-2.5 py-1.5 border border-[#EAEAEA] rounded-lg bg-white"
                  />
                  <input
                    type="number"
                    placeholder="Capacity"
                    value={tier1Capacity}
                    onChange={(e) => setTier1Capacity(e.target.value)}
                    className="px-2.5 py-1.5 border border-[#EAEAEA] rounded-lg bg-white"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Tier 2 Name"
                    value={tier2Name}
                    onChange={(e) => setTier2Name(e.target.value)}
                    className="px-2.5 py-1.5 border border-[#EAEAEA] rounded-lg bg-white"
                  />
                  <input
                    type="number"
                    placeholder="Price ($)"
                    value={tier2Price}
                    onChange={(e) => setTier2Price(e.target.value)}
                    className="px-2.5 py-1.5 border border-[#EAEAEA] rounded-lg bg-white"
                  />
                  <input
                    type="number"
                    placeholder="Capacity"
                    value={tier2Capacity}
                    onChange={(e) => setTier2Capacity(e.target.value)}
                    className="px-2.5 py-1.5 border border-[#EAEAEA] rounded-lg bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-[#111111] block mb-1">Description & Policies</label>
                <textarea
                  rows={2}
                  value={newEventDesc}
                  onChange={(e) => setNewEventDesc(e.target.value)}
                  placeholder="Outline event highlights, door opening schedule, and attendee guidelines..."
                  className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="py-2 px-4 border border-[#EAEAEA] rounded-xl hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="py-2 px-5 bg-[#315EFB] hover:bg-[#254bd6] text-white font-semibold rounded-xl disabled:opacity-50"
                >
                  {isSubmitting ? 'Submitting...' : 'Submit Event for Moderation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
