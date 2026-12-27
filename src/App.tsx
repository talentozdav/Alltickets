import React, { useState, useEffect } from 'react';
import heroStadium from './assets/images/hero_stadium_concert_1796004031787.jpg';
import { SportsDirectory } from './components/SportsDirectory';
import {
  Search,
  Ticket,
  ChevronRight,
  ArrowRight,
  Check,
  AlertCircle,
  Download,
  Trash2,
} from 'lucide-react';
import { Navbar } from './components/Navbar';
import { EventCard } from './components/EventCard';
import { CinemaSeatPicker } from './components/CinemaSeatPicker';
import { CheckoutModal } from './components/CheckoutModal';
import { TicketDetailModal } from './components/TicketDetailModal';
import { TransferModal } from './components/TransferModal';
import { RefundModal } from './components/RefundModal';
import { StaffScannerView } from './components/StaffScannerView';
import { OrganizerPortal } from './components/OrganizerPortal';
import { AdminPortal } from './components/AdminPortal';
import { DailyDiscovery } from './components/DailyDiscovery';
import { AdminClaimModal } from './components/AdminClaimModal';
import { CustomerAuthModal } from './components/CustomerAuthModal';
import { VipRequestModal } from './components/VipRequestModal';
import { Footer } from './components/Footer';
import { PoliciesModal } from './components/PoliciesModal';
import {
  EventItem,
  EventCategory,
  Venue,
  ReservationHold,
  DigitalTicket,
  Order,
  Seat,
  CurrencyCode,
  UserRole,
  Profile,
  VipExperienceItem,
  VipRequestRecord,
} from './types';
import { api } from './lib/api';
import { formatConvertedPrice, formatPrice, formatDate, formatTime } from './lib/formatters';

export default function App() {
  const [currentView, setCurrentView] = useState<'home' | 'discover' | 'sports-directory' | 'event-detail' | 'wallet' | 'scanner' | 'organizer' | 'admin'>(() => /^(\/(nba|nfl|mlb|nhl)(\/|$)|\/sports$)/.test(window.location.pathname) ? 'sports-directory' : 'home');
  const [sportsPath, setSportsPath] = useState(window.location.pathname);

  const handleSportsNavigate = (path: string) => {
    window.history.pushState({}, '', path);
    setSportsPath(path);
    setCurrentView('sports-directory');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const syncPath = () => {
      const path = window.location.pathname;
      setSportsPath(path);
      if (/^(\/(nba|nfl|mlb|nhl)(\/|$)|\/sports$)/.test(path)) setCurrentView('sports-directory');
      else if (currentView === 'sports-directory') setCurrentView('home');
    };
    window.addEventListener('popstate', syncPath);
    return () => window.removeEventListener('popstate', syncPath);
  }, [currentView]);
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [selectedCity, setSelectedCity] = useState<string>('all');
  const [userRole, setUserRole] = useState<UserRole>('customer');
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);

  // Core Data
  const [categories, setCategories] = useState<EventCategory[]>([]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [vipExperiences, setVipExperiences] = useState<VipExperienceItem[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [tickets, setTickets] = useState<DigitalTicket[]>([]);

  // Discovery Filter State
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>(() => new URLSearchParams(window.location.search).get('search') || '');
  const [sortBy, setSortBy] = useState<string>('popular');
  const [filterSeatedOnly] = useState<boolean>(false);

  // Event Detail Purchase State
  const [selectedTicketTypeQuantities, setSelectedTicketTypeQuantities] = useState<{ [ticketTypeId: string]: number }>({});
  const [selectedSeats, setSelectedSeats] = useState<Seat[]>([]);
  const [seatLimitWarning, setSeatLimitWarning] = useState<string | null>(null);
  const [activeReservation, setActiveReservation] = useState<ReservationHold | null>(null);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [isReserving, setIsReserving] = useState(false);

  // Modals & Lookup
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [hasPendingPaymentRequest, setHasPendingPaymentRequest] = useState(false);
  const [showAdminClaimModal, setShowAdminClaimModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [selectedVipForRequest, setSelectedVipForRequest] = useState<VipExperienceItem | null>(null);
  const [inspectingTicket, setInspectingTicket] = useState<DigitalTicket | null>(null);
  const [transferringTicket, setTransferringTicket] = useState<DigitalTicket | null>(null);
  const [refundingTicket, setRefundingTicket] = useState<DigitalTicket | null>(null);
  const [activePolicyModal, setActivePolicyModal] = useState<'terms' | 'privacy' | 'refund' | 'transfer' | 'organizer' | null>(null);
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [gdprMessage, setGdprMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  // Wallet Order & Request Lookup (works across browser reloads for guests & signed-in users)
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupRef, setLookupRef] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    orders: Order[];
    tickets: DigitalTicket[];
    paymentRequests: any[];
    bitcoinSubmissions: any[];
    vipRequests: VipRequestRecord[];
  } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  const handleRoleChange = async (role: UserRole) => {
    if (role === 'admin') {
      setShowAdminClaimModal(true);
      return;
    }
    try {
      const res = await api.switchRole(role);
      setCurrentUser(res.profile);
      setUserRole(res.profile.role);
      if (role === 'organizer') setCurrentView('organizer');
      else if (role === 'staff') setCurrentView('scanner');
      else if (role === 'customer') setCurrentView('wallet');
      await loadPlatformData();
    } catch {
      setShowAuthModal(true);
    }
  };

  useEffect(() => {
    loadPlatformData();
  }, [selectedCity, selectedCategory, searchQuery, sortBy, filterSeatedOnly]);

  useEffect(() => {
    loadVipData();
  }, []);

  const loadVipData = async () => {
    try {
      const vips = await api.getVipExperiences();
      setVipExperiences(vips);
    } catch (err) {
      console.error('Failed to load VIP Approval Certificate listings:', err);
    }
  };

  const loadPlatformData = async () => {
    try {
      const [cats, vens, evts, tkts] = await Promise.all([
        api.getCategories(),
        api.getVenues(),
        api.getEvents({
          city: selectedCity !== 'all' ? selectedCity : undefined,
          category: selectedCategory !== 'all' ? selectedCategory : undefined,
          search: searchQuery.trim() || undefined,
          isSeated: filterSeatedOnly ? true : undefined,
          sort: sortBy,
        }),
        api.getTickets(),
      ]);

      setCategories(cats);
      setVenues(vens);
      setEvents(evts);
      setTickets(tkts);
    } catch (err) {
      console.error('Failed to load marketplace data:', err);
    }
  };

  useEffect(() => {
    if (currentView === 'wallet' && currentUser) {
      api.lookupOrders().then(setLookupResult).catch(() => {});
    }
  }, [currentView, currentUser]);

  const handleAuthSuccess = async (profile: Profile) => {
    setCurrentUser(profile);
    setUserRole(profile.role);
    setCurrency(profile.preferredCurrency || currency);
    setShowAuthModal(false);
    await loadPlatformData();
    if (profile.role === 'organizer') {
      setCurrentView('organizer');
    } else if (profile.role === 'staff') {
      setCurrentView('scanner');
    } else {
      const orders = await api.lookupOrders().catch(() => null);
      if (orders) setLookupResult(orders);
    }
  };

  const handleSignOut = () => {
    api.setSessionToken(null);
    setCurrentUser(null);
    setUserRole('customer');
    setTickets([]);
    setLookupResult(null);
    setCurrentView('home');
  };

  const handleNavigate = (view: string, filterCat?: string) => {
    if (view === 'home') {
      window.history.pushState({}, '', '/');
      setSportsPath('/');
    }
    if (filterCat && ['sports', 'nba', 'nfl', 'mlb', 'nhl'].includes(filterCat)) {
      handleSportsNavigate(filterCat === 'sports' ? '/sports' : `/${filterCat}`);
      return;
    }
    if (view === 'vip-pricing') {
      setCurrentView('home');
      window.setTimeout(() => {
        document.getElementById('a-list-vip-pricing')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
      return;
    }
    if (filterCat) {
      const leagueSearch: Record<string, string> = {
        mlb: 'MLB',
        nfl: 'NFL',
        nhl: 'NHL',
        nba: 'NBA',
        'premier-league': 'Premier League',
        'champions-league': 'Champions League',
      };
      if (leagueSearch[filterCat]) {
        setSelectedCategory('sports');
        setSearchQuery(leagueSearch[filterCat]);
      } else {
        setSelectedCategory(filterCat);
        if (filterCat === 'all') setSearchQuery('');
      }
    }
    setCurrentView(view as any);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectEvent = (event: EventItem) => {
    setSelectedEvent(event);
    setSelectedSeats([]);
    setSeatLimitWarning(null);
    const defaultQty: { [id: string]: number } = {};
    if (event.ticketTypes.length > 0) {
      defaultQty[event.ticketTypes[0].id] = 1;
    }
    setSelectedTicketTypeQuantities(defaultQty);
    setPurchaseError(null);
    setCurrentView('event-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleCinemaSeat = (seat: Seat) => {
    setSeatLimitWarning(null);
    setSelectedSeats(prev => {
      const exists = prev.some(s => s.id === seat.id);
      if (exists) {
        return prev.filter(s => s.id !== seat.id);
      } else {
        if (prev.length >= 6) {
          setSeatLimitWarning('Maximum 6 seats per transaction.');
          return prev;
        }
        return [...prev, seat];
      }
    });
  };

  const handleStartCheckout = async () => {
    if (!selectedEvent) return;
    const items = selectedEvent.isSeated
      ? selectedSeats
          .map(seat => ({
            ticketTypeId: selectedEvent.ticketTypes[0]?.id,
            seatId: seat.id,
            quantity: 1,
          }))
          .filter(item => Boolean(item.ticketTypeId))
      : Object.entries(selectedTicketTypeQuantities)
          .filter(([, quantity]) => quantity > 0)
          .map(([ticketTypeId, quantity]) => ({ ticketTypeId, quantity }));
    if (items.length === 0) {
      setPurchaseError(selectedEvent.isSeated ? 'Select at least one available seat.' : 'Select at least one ticket.');
      return;
    }
    setIsReserving(true);
    setPurchaseError(null);
    try {
      const reservation = await api.createReservation({ eventId: selectedEvent.id, items });
      setHasPendingPaymentRequest(false);
      setActiveReservation(reservation);
      setShowCheckoutModal(true);
    } catch (error: any) {
      setPurchaseError(error.message || 'Unable to reserve tickets. Please try again.');
    } finally {
      setIsReserving(false);
    }
  };

  const handleOrderSuccess = (order: Order, newTickets: DigitalTicket[]) => {
    setHasPendingPaymentRequest(false);
    setShowCheckoutModal(false);
    setActiveReservation(null);
    setTickets(prev => [...newTickets, ...prev]);
    if (newTickets.length > 0) {
      setInspectingTicket(newTickets[0]);
    }
    setCurrentView('wallet');
  };

  const handleLookupOrders = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupLoading(true);
    try {
      const res = await api.lookupOrders(lookupEmail.trim(), lookupRef.trim());
      setLookupResult(res);
      if (res.tickets.length > 0) {
        setTickets(res.tickets);
      }
    } catch (err: any) {
      setLookupError(err.message || 'Unable to find matching records.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleNewsletterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newsletterEmail.trim()) {
      setNewsletterSubscribed(true);
    }
  };

  const displayTickets = lookupResult?.tickets?.length ? lookupResult.tickets : tickets;

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#111111]">
      <Navbar
        currentView={currentView}
        onNavigate={handleNavigate}
        currency={currency}
        onCurrencyChange={setCurrency}
        selectedCity={selectedCity}
        onCityChange={setSelectedCity}
        userRole={userRole}
        currentUser={currentUser}
        onRoleChange={handleRoleChange}
        onOpenAuth={() => setShowAuthModal(true)}
        onSignOut={handleSignOut}
        ticketCount={displayTickets.filter(t => t.status === 'valid').length}
      />

      <main className="flex-1">
        {/* 1. HOMEPAGE */}
        {currentView === 'home' && (
          <div className="space-y-16">
            {/* Hero Section */}
            <section className="relative bg-black text-white overflow-hidden">
              <div className="absolute inset-0 z-0">
                <img
                  src={heroStadium}
                  alt="Stadium Concert Atmosphere"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-50 scale-102"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
              </div>

              <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 sm:py-32 flex flex-col items-center text-center space-y-8">
                <div className="space-y-4 max-w-3xl">
                  <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-widest text-slate-300">
                    <span>United States, UK & Europe</span>
                    <span aria-hidden="true">·</span>
                    <span>Verified Digital Inventory</span>
                  </div>

                  <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white leading-tight" style={{ textWrap: 'balance' }}>
                    Every experience. One destination.
                  </h1>

                  <p className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
                    Discover, reserve, and manage verified digital passes for world tours, reserved cinema premieres, live sports, and reviewed VIP Approval Certificates.
                  </p>
                </div>

                <div className="w-full max-w-2xl bg-white p-2 rounded-2xl shadow-2xl flex flex-col sm:flex-row items-center gap-2 border border-slate-200">
                  <div className="relative flex-1 w-full flex items-center pl-3">
                    <Search className="w-4 h-4 text-[#717171] shrink-0" />
                    <input
                      type="text"
                      placeholder="Search artists, movies, sports, shows, or venues..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleNavigate('discover');
                      }}
                      className="w-full text-xs sm:text-sm px-3 py-2.5 text-[#111111] focus:outline-hidden"
                    />
                  </div>

                  <button
                    onClick={() => handleNavigate('discover')}
                    className="w-full sm:w-auto py-2.5 px-6 bg-[#315EFB] hover:bg-[#254bd6] text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap"
                  >
                    Explore Events
                  </button>
                </div>
              </div>
            </section>

            {/* Quick Category Strip */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
                {categories.map(cat => (
                  <button
                    key={cat.id}
                    onClick={() => handleNavigate('discover', cat.slug)}
                    className="p-4 rounded-xl border border-[#EAEAEA] bg-white hover:border-slate-300 hover:shadow-xs transition-all text-left flex flex-col justify-between group"
                  >
                    <span className="text-xs font-bold text-[#111111] group-hover:text-[#315EFB] transition-colors">
                      {cat.name}
                    </span>
                    <span className="text-[11px] text-[#717171] mt-1 line-clamp-1">
                      {cat.description}
                    </span>
                  </button>
                ))}
              </div>
            </section>


            {/* Discover by City */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#315EFB]">Explore destinations</p>
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111111]">Discover events by city</h2>
                  <p className="mt-1 text-xs text-[#717171]">Find live experiences in major entertainment destinations.</p>
                </div>
                <button onClick={() => { setSelectedCity('all'); handleNavigate('discover', 'all'); }} className="text-xs font-semibold text-[#315EFB] hover:underline">All destinations</button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  { city: 'New York', country: 'United States', image: 'https://images.unsplash.com/photo-1518391846015-55a9cc003b25?auto=format&fit=crop&w=700&q=85' },
                  { city: 'Los Angeles', country: 'United States', image: 'https://images.unsplash.com/photo-1515894347714-2f7e3f6e5f4e?auto=format&fit=crop&w=700&q=85' },
                  { city: 'Miami', country: 'United States', image: 'https://images.unsplash.com/photo-1535498730771-e735b998cd64?auto=format&fit=crop&w=700&q=85' },
                  { city: 'London', country: 'United Kingdom', image: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?auto=format&fit=crop&w=700&q=85' },
                  { city: 'Paris', country: 'France', image: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=700&q=85' },
                  { city: 'Berlin', country: 'Germany', image: 'https://images.unsplash.com/photo-1560969184-10fe8719e047?auto=format&fit=crop&w=700&q=85' },
                ].map(({ city, country, image }) => (
                  <button key={city} onClick={() => { setSelectedCity(city); handleNavigate('discover', 'all'); }} className="group relative h-36 sm:h-44 overflow-hidden rounded-2xl text-left bg-slate-200">
                    <img src={image} alt={city} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                    <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                    <span className="absolute bottom-3 left-3 right-3 text-white">
                      <span className="block text-sm font-bold">{city}</span>
                      <span className="block text-[10px] text-white/80">{country}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Sports discovery */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#315EFB]">Live sport</p>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111111]">Find your next game</h2>
                <p className="mt-1 text-xs text-[#717171]">Browse major leagues and competitions. Listings appear when event and ticket information is available.</p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {[
                  { name: 'All Sports', slug: 'sports' },
                  { name: 'MLB', slug: 'mlb' },
                  { name: 'NFL', slug: 'nfl' },
                  { name: 'NHL', slug: 'nhl' },
                  { name: 'NBA', slug: 'nba' },
                  { name: 'Premier League', slug: 'premier-league' },
                  { name: 'Champions League', slug: 'champions-league' },
                ].map(({ name, slug }) => (
                  <button key={slug} onClick={() => handleNavigate('discover', slug)} className="rounded-xl border border-[#EAEAEA] px-3 py-4 text-left text-xs font-semibold text-[#111111] hover:border-[#315EFB] hover:text-[#315EFB] hover:bg-blue-50/40 transition-colors">
                    {name}<span className="mt-1 block text-[10px] font-normal text-[#717171]">Explore events <span aria-hidden="true">→</span></span>
                  </button>
                ))}
              </div>
            </section>
            {/* Trending Events */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111111]">
                    Trending Experiences
                  </h2>
                  <p className="text-xs text-[#717171] mt-0.5">
                    Curated ticketed events across London, New York, Paris, Berlin, and Los Angeles.
                  </p>
                </div>

                <button
                  onClick={() => handleNavigate('discover')}
                  className="flex items-center gap-1 text-xs font-semibold text-[#315EFB] hover:underline"
                >
                  <span>View All ({events.length})</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {events.map(event => (
                  <EventCard
                    key={event.id}
                    event={event}
                    currentCurrency={currency}
                    onSelect={handleSelectEvent}
                  />
                ))}
              </div>
            </section>

            {/* Cinema Spotlight — sourced from the live event catalog */}
            {events.filter(event => event.categorySlug === 'cinema').slice(0, 1).map(cinemaEvent => (
              <section key={cinemaEvent.id} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="bg-slate-950 rounded-3xl overflow-hidden text-white grid grid-cols-1 lg:grid-cols-12 items-stretch">
                  <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-between gap-6">
                    <div className="space-y-3">
                      <div className="text-xs font-semibold uppercase tracking-widest text-[#8EA5FF]">Cinema & Screenings · Featured listing</div>
                      <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{cinemaEvent.title}</h3>
                      <p className="text-sm text-slate-300 leading-relaxed">
                        {cinemaEvent.venue?.name || 'Venue details available on the event page'}
                        {cinemaEvent.venue?.city ? ` · ${cinemaEvent.venue.city}` : ''}
                        {` · ${formatDate(cinemaEvent.startTime)}`}
                      </p>
                    </div>
                    <button onClick={() => handleSelectEvent(cinemaEvent)} className="self-start py-3 px-6 bg-[#315EFB] hover:bg-[#254bd6] text-white text-xs font-semibold rounded-xl transition-colors">
                      View screening & tickets
                    </button>
                  </div>
                  <div className="lg:col-span-5 relative min-h-[240px] bg-slate-800">
                    <img src={cinemaEvent.imageUrl} alt={cinemaEvent.title} loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover" />
                  </div>
                </div>
              </section>
            ))}

            {/* VIP Approval Certificate Spotlight */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="bg-slate-50 border border-[#EAEAEA] rounded-3xl p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 relative aspect-square sm:aspect-[4/3] rounded-2xl overflow-hidden shadow-xs">
                  <img
                    src="/src/assets/images/celebrity_vip_lounge_1796004032515.jpg"
                    alt="VIP Lounge Experience"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="lg:col-span-7 space-y-6">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#315EFB]">
                      <span>VIP Approval Certificates</span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span>Review Required Prior to Issuance</span>
                    </div>
                    <h3 className="text-2xl sm:text-3xl font-bold text-[#111111]">
                      VIP Approval Certificates with Documented Review
                    </h3>
                    <p className="text-xs sm:text-sm text-[#717171] leading-relaxed">
                      Every VIP Approval Certificate listing is request-based and reviewed for official schedule availability and documented authorization before settlement instructions or certificates are issued.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3.5 bg-white border border-[#EAEAEA] rounded-xl space-y-1">
                      <span className="font-semibold text-[#111111] block">Administrative Review</span>
                      <p className="text-[#717171]">Requests require approval and availability confirmation—never unverified claims.</p>
                    </div>
                    <div className="p-3.5 bg-white border border-[#EAEAEA] rounded-xl space-y-1">
                      <span className="font-semibold text-[#111111] block">Transparent Status Tracking</span>
                      <p className="text-[#717171]">Track pending, approved, in-progress, or completed requests in My Tickets.</p>
                    </div>
                  </div>

                  <button
                    onClick={() => handleNavigate('vip-pricing')}
                    className="py-2.5 px-5 bg-[#111111] hover:bg-black text-white text-xs font-semibold rounded-xl transition-colors"
                  >
                    Browse VIP Approval Certificates
                  </button>
                </div>
              </div>
            </section>

            {/* A-list VIP Approval Certificate Directory (Backend-driven & Admin editable) */}
            <section id="a-list-vip-pricing" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 scroll-mt-24">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-widest text-[#315EFB]">
                    A-list spotlight · VIP Approval Certificates
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]">
                    Request-based access. Transparent price guidance.
                  </h2>
                  <p className="text-xs text-[#717171] max-w-2xl">
                    Guide pricing reflects administrative estimates. All VIP Approval Certificate requests are subject to schedule verification, written approval, and verified settlement.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {vipExperiences.map((artist) => (
                  <article key={artist.id} className="rounded-2xl border border-[#EAEAEA] bg-white overflow-hidden flex flex-col justify-between">
                    <div>
                      {artist.imageUrl ? (
                        <>
                          <img
                            src={artist.imageUrl}
                            alt={artist.celebrityName}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={(event) => {
                              event.currentTarget.hidden = true;
                              const fallback = event.currentTarget.nextElementSibling as HTMLElement | null;
                              if (fallback) fallback.hidden = false;
                            }}
                            className="w-full h-56 object-cover object-top bg-slate-100"
                          />
                          <div hidden className="w-full h-56 bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center text-3xl font-bold text-slate-400">
                            {artist.celebrityName.split(' ').map((part) => part[0]).slice(0, 2).join('')}
                          </div>
                        </>
                      ) : (
                        <div className="w-full h-56 bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center text-3xl font-bold text-slate-400">
                          {artist.celebrityName.split(' ').map((part) => part[0]).slice(0, 2).join('')}
                        </div>
                      )}
                      <div className="p-5 pb-3 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-bold text-[#111111]">{artist.celebrityName}</h3>
                            <p className="text-xs text-[#717171] mt-0.5">{artist.categoryLabel}</p>
                          </div>
                          <span className="shrink-0 text-[10px] font-mono uppercase tracking-wider text-[#717171]">
                            {artist.status.replaceAll('_', ' ')}
                          </span>
                        </div>
                        <div className="pt-2 border-t border-slate-100 flex items-baseline justify-between gap-2">
                          <div className="text-2xl font-bold tracking-tight text-[#111111] font-mono tabular-nums">
                            {formatConvertedPrice(artist.basePriceCents, artist.currency, currency)}
                          </div>
                          {currency !== artist.currency && (
                            <span className="text-[11px] font-mono text-[#717171]">
                              {formatPrice(artist.basePriceCents, artist.currency)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="px-5 pb-5 space-y-3">
                      <button
                        type="button"
                        disabled={artist.status === 'unavailable'}
                        onClick={() => setSelectedVipForRequest(artist)}
                        className="w-full py-2.5 px-4 bg-[#111111] hover:bg-black text-white text-xs font-semibold rounded-xl transition-colors disabled:opacity-40"
                      >
                        {artist.status === 'unavailable' ? 'Currently Unavailable' : 'Request VIP Approval Certificate'}
                      </button>
                      {artist.imageCredit && (
                        <p className="text-[10px] text-slate-500">
                          Photo: <a href={artist.imageSource} target="_blank" rel="noreferrer" className="underline">{artist.imageCredit}</a> ·{' '}
                          <a href={artist.imageLicenseUrl} target="_blank" rel="noreferrer" className="underline">{artist.imageLicense}</a>
                        </p>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* Organizer Partnership CTA */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="bg-white border border-[#EAEAEA] rounded-2xl p-8 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xs">
                <div className="space-y-2 max-w-xl">
                  <h3 className="text-xl font-bold text-[#111111]">
                    Sell tickets with AllTickets Marketplace
                  </h3>
                  <p className="text-xs text-[#717171] leading-relaxed">
                    Create an Organizer account to list concerts, festivals, theatre, and sports inventory with configurable fees and real-time gate barcode scanning.
                  </p>
                </div>

                <button
                  onClick={() => {
                    if (currentUser?.role === 'organizer' || currentUser?.role === 'admin') {
                      setCurrentView('organizer');
                    } else if (import.meta.env.DEV) {
                      handleRoleChange('organizer');
                    } else {
                      setShowAuthModal(true);
                    }
                  }}
                  className="py-3 px-6 bg-[#315EFB] hover:bg-[#254bd6] text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shadow-xs"
                >
                  Access Organizer Portal
                </button>
              </div>
            </section>

            {/* Newsletter */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="bg-slate-50 border border-[#EAEAEA] rounded-2xl p-8 text-center max-w-xl mx-auto space-y-4">
                <h3 className="text-lg font-bold text-[#111111]">Stay ahead of premiere releases</h3>
                <p className="text-xs text-[#717171]">
                  Receive early access notifications for stadium tours and cinema premieres.
                </p>
                {newsletterSubscribed ? (
                  <div className="p-3 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5">
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Subscribed to AllTickets updates.</span>
                  </div>
                ) : (
                  <form onSubmit={handleNewsletterSubmit} className="flex gap-2">
                    <input
                      type="email"
                      required
                      placeholder="Enter your email address"
                      value={newsletterEmail}
                      onChange={(e) => setNewsletterEmail(e.target.value)}
                      className="flex-1 text-xs px-3.5 py-2.5 bg-white border border-[#EAEAEA] rounded-xl focus:outline-hidden focus:border-[#315EFB]"
                    />
                    <button type="submit" className="py-2.5 px-5 bg-[#111111] hover:bg-black text-white text-xs font-semibold rounded-xl whitespace-nowrap">
                      Subscribe
                    </button>
                  </form>
                )}
              </div>
            </section>

            <DailyDiscovery />
          </div>
        )}

        {/* 2. DISCOVER / SEARCH CATALOG */}
        {currentView === 'discover' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <div className="space-y-4 pb-6 border-b border-[#EAEAEA]">
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111111]">
                  Discover Events & Experiences
                </h1>
                <p className="text-xs text-[#717171] mt-1">
                  Search verified concerts, cinema screenings, sports, festivals, comedy, and theatre.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3">
                <div className="relative flex-1 w-full">
                  <Search className="w-4 h-4 absolute left-3 top-3 text-[#717171]" />
                  <input
                    type="text"
                    placeholder="Search by artist, event title, or venue..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full text-xs pl-9 pr-3 py-2.5 border border-[#EAEAEA] rounded-xl focus:outline-hidden focus:border-[#315EFB]"
                  />
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="text-xs py-2.5 px-3 border border-[#EAEAEA] rounded-xl bg-white text-[#111111]"
                  >
                    <option value="all">All Categories</option>
                    {categories.map(c => (
                      <option key={c.id} value={c.slug}>{c.name}</option>
                    ))}
                  </select>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="text-xs py-2.5 px-3 border border-[#EAEAEA] rounded-xl bg-white text-[#111111]"
                  >
                    <option value="popular">Popular First</option>
                    <option value="date_asc">Upcoming Date</option>
                    <option value="price_low">Price: Low to High</option>
                    <option value="price_high">Price: High to Low</option>
                  </select>
                </div>
              </div>
            </div>

            {events.length === 0 ? (
              <div className="py-16 text-center space-y-3">
                <AlertCircle className="w-8 h-8 text-[#717171] mx-auto" />
                <h3 className="text-base font-bold text-[#111111]">No matching experiences found</h3>
                <p className="text-xs text-[#717171]">Try clearing your search query or choosing another category.</p>
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                  }}
                  className="py-2 px-4 bg-slate-100 text-xs font-semibold rounded-lg hover:bg-slate-200"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {events.map(event => (
                  <EventCard
                    key={event.id}
                    event={event}
                    currentCurrency={currency}
                    onSelect={handleSelectEvent}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {currentView === 'sports-directory' && <SportsDirectory pathname={sportsPath} onNavigate={handleSportsNavigate} />}

        {/* 3. EVENT DETAIL PAGE */}
        {currentView === 'event-detail' && selectedEvent && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
            <div className="flex items-center gap-2 text-xs text-[#717171]">
              <button onClick={() => setCurrentView('home')} className="hover:text-[#111111]">Home</button>
              <span aria-hidden="true">/</span>
              <button onClick={() => handleNavigate('discover', selectedEvent.categorySlug)} className="hover:text-[#111111]">
                {selectedEvent.categoryName}
              </button>
              <span aria-hidden="true">/</span>
              <span className="text-[#111111] font-medium truncate max-w-xs">{selectedEvent.title}</span>
            </div>

            <div className="relative aspect-[21/9] sm:aspect-[24/9] w-full rounded-2xl overflow-hidden bg-slate-900 shadow-xs">
              <img
                src={selectedEvent.imageUrl}
                alt={selectedEvent.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
              <div className="absolute bottom-6 left-6 right-6 text-white space-y-2">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                  <span>{selectedEvent.categoryName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedEvent.venue.city}, {selectedEvent.venue.country}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDate(selectedEvent.startTime)}</span>
                </div>
                <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight">
                  {selectedEvent.title}
                </h1>
                {selectedEvent.performer && (
                  <p className="text-xs sm:text-sm text-slate-300">{selectedEvent.performer}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-7 space-y-8">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 p-4 bg-slate-50 border border-[#EAEAEA] rounded-xl text-xs">
                  <div className="space-y-1">
                    <span className="text-[#717171] uppercase tracking-wider block font-semibold text-[10px]">Date & Time</span>
                    <p className="font-bold text-[#111111]">{formatDate(selectedEvent.startTime)}</p>
                    <p className="text-[#717171]">{formatTime(selectedEvent.startTime)}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[#717171] uppercase tracking-wider block font-semibold text-[10px]">Venue</span>
                    <p className="font-bold text-[#111111]">{selectedEvent.venue.name}</p>
                    <p className="text-[#717171]">{selectedEvent.venue.address}, {selectedEvent.venue.city}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[#717171] uppercase tracking-wider block font-semibold text-[10px]">Age Requirement</span>
                    <p className="font-bold text-[#111111]">{selectedEvent.ageRestriction}</p>
                    <p className="text-[#717171]">Official ID Checked</p>
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="text-base font-bold text-[#111111]">About This Experience</h3>
                  <p className="text-xs sm:text-sm text-[#717171] leading-relaxed whitespace-pre-line">
                    {selectedEvent.description}
                  </p>
                </div>

                {selectedEvent.isSeated && selectedEvent.seatMap && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-bold text-[#111111]">Interactive Auditorium Seating</h3>
                      <span className="text-xs text-[#717171]">{selectedEvent.seatMap.auditoriumName}</span>
                    </div>
                    {seatLimitWarning && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                        {seatLimitWarning}
                      </div>
                    )}
                    <CinemaSeatPicker
                      seatMap={selectedEvent.seatMap}
                      currency={selectedEvent.currency}
                      selectedSeats={selectedSeats}
                      onToggleSeat={handleToggleCinemaSeat}
                    />
                  </div>
                )}

                {selectedEvent.policies && (
                  <div className="space-y-2 p-4 bg-slate-50 border border-slate-100 rounded-xl text-xs text-[#717171]">
                    <span className="font-semibold text-[#111111] block">Organizer Policies & Entry Rules</span>
                    <p>{selectedEvent.policies}</p>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 sticky top-24">
                <div className="bg-white border border-[#EAEAEA] rounded-2xl p-6 shadow-sm space-y-6">
                  <div className="flex items-center justify-between pb-4 border-b border-[#EAEAEA]">
                    <div>
                      <span className="text-xs text-[#717171] block">Admission Starting From</span>
                      <span className="text-2xl font-bold font-mono text-[#111111] tabular-nums">
                        {formatConvertedPrice(selectedEvent.startingPriceCents, selectedEvent.currency, currency)}
                      </span>
                      {currency !== selectedEvent.currency && (
                        <span className="block text-[11px] font-mono text-[#717171]">
                          Settled in {formatPrice(selectedEvent.startingPriceCents, selectedEvent.currency)}
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 py-1 px-2.5 rounded-md border border-emerald-200">
                      Live Inventory
                    </span>
                  </div>

                  {!selectedEvent.isSeated && (
                    <div className="space-y-3">
                      <label className="text-xs font-semibold uppercase tracking-wider text-[#717171] block">
                        Select Ticket Tiers
                      </label>
                      <div className="space-y-3">
                        {selectedEvent.ticketTypes.map(tier => {
                          const currentQty = selectedTicketTypeQuantities[tier.id] || 0;
                          const available = tier.totalInventory - (tier.reservedInventory + tier.soldInventory);
                          return (
                            <div key={tier.id} className="p-3.5 border border-[#EAEAEA] rounded-xl space-y-2 hover:border-slate-300 transition-colors">
                              <div className="flex items-center justify-between">
                                <div>
                                  <h4 className="text-xs font-bold text-[#111111]">{tier.name}</h4>
                                  <p className="text-[11px] text-[#717171]">{tier.description}</p>
                                </div>
                                <span className="text-xs font-mono font-bold text-[#111111] tabular-nums ml-2">
                                  {formatConvertedPrice(tier.priceCents, selectedEvent.currency, currency)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                                <span className="text-[11px] text-[#717171]">
                                  {available > 0 ? `${available} available` : 'Sold out'}
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedTicketTypeQuantities(prev => ({
                                      ...prev,
                                      [tier.id]: Math.max(0, currentQty - 1)
                                    }))}
                                    className="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 text-[#111111] font-bold flex items-center justify-center"
                                  >
                                    -
                                  </button>
                                  <span className="font-mono font-semibold w-5 text-center tabular-nums">{currentQty}</span>
                                  <button
                                    type="button"
                                    disabled={available <= currentQty}
                                    onClick={() => setSelectedTicketTypeQuantities(prev => ({
                                      ...prev,
                                      [tier.id]: Math.min(tier.maxPerOrder, currentQty + 1)
                                    }))}
                                    className="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 text-[#111111] font-bold flex items-center justify-center disabled:opacity-40"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {purchaseError && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{purchaseError}</span>
                    </div>
                  )}

                  <div className="space-y-2">
                    <button
                      onClick={handleStartCheckout}
                      disabled={isReserving}
                      className="w-full py-3 px-4 bg-[#315EFB] hover:bg-[#254bd6] text-white text-sm font-semibold rounded-xl transition-colors shadow-sm disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {isReserving ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>Locking Inventory (10m Hold)...</span>
                        </>
                      ) : (
                        <>
                          <span>Proceed to Secure Checkout</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                    <p className="text-[11px] text-center text-[#717171]">
                      10-minute atomic inventory reservation lock enforced.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 4. CUSTOMER TICKET WALLET & ORDER/REQUEST TRACKER */}
        {currentView === 'wallet' && (
          <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#EAEAEA]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="p-2 bg-[#315EFB]/10 text-[#315EFB] rounded-lg">
                    <Ticket className="w-5 h-5" />
                  </span>
                  <h1 className="text-2xl font-bold tracking-tight text-[#111111]">
                    My Tickets, Orders & Requests
                  </h1>
                </div>
                <p className="text-xs text-[#717171] mt-1">
                  {currentUser
                    ? `${currentUser.fullName} (${currentUser.email}) · Signed in`
                    : 'Sign in or look up guest checkout records by email & reference across browser sessions.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!currentUser && (
                  <button
                    onClick={() => setShowAuthModal(true)}
                    className="py-2 px-3.5 bg-[#315EFB] text-white rounded-xl text-xs font-semibold"
                  >
                    Sign In / Register
                  </button>
                )}
                {currentUser && (
                  <>
                    <button
                      onClick={async () => {
                        try {
                          await api.exportUserData();
                          setGdprMessage({ kind: 'success', text: 'Personal data archive exported successfully per GDPR/CCPA.' });
                        } catch (e: any) {
                          setGdprMessage({ kind: 'error', text: e.message || 'Export failed.' });
                        }
                      }}
                      className="py-2 px-3 border border-[#EAEAEA] rounded-xl hover:bg-slate-50 text-xs font-semibold text-[#111111] flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5 text-[#717171]" />
                      <span>Export Data</span>
                    </button>

                    {!deleteConfirmOpen ? (
                      <button
                        onClick={() => setDeleteConfirmOpen(true)}
                        className="py-2 px-3 border border-red-200 rounded-xl hover:bg-red-50 text-xs font-semibold text-red-700 flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Account</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 p-1.5 bg-red-50 border border-red-200 rounded-xl text-xs">
                        <span className="text-red-800 font-semibold px-1">Confirm deletion?</span>
                        <button
                          onClick={async () => {
                            try {
                              await api.deleteAccount();
                              setDeleteConfirmOpen(false);
                              handleSignOut();
                            } catch (e: any) {
                              setGdprMessage({ kind: 'error', text: e.message || 'Deletion failed.' });
                            }
                          }}
                          className="px-2.5 py-1 bg-red-600 text-white rounded-lg font-semibold"
                        >
                          Yes, Delete
                        </button>
                        <button onClick={() => setDeleteConfirmOpen(false)} className="px-2 py-1 text-[#717171]">
                          Cancel
                        </button>
                      </div>
                    )}
                  </>
                )}

                <button
                  onClick={() => handleNavigate('discover')}
                  className="py-2 px-4 border border-[#EAEAEA] rounded-xl hover:bg-slate-50 text-xs font-semibold text-[#111111]"
                >
                  Browse Events
                </button>
              </div>
            </div>

            {gdprMessage && (
              <div
                className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
                  gdprMessage.kind === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>{gdprMessage.text}</span>
              </div>
            )}

            {/* Order / Payment / VIP Request Lookup */}
            <div className="bg-slate-50 border border-[#EAEAEA] rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-[#111111]">Order, Payment & VIP Request Lookup</h2>
                <p className="text-xs text-[#717171]">
                  Retrieve guest orders, Bitcoin txID status, manual payment instructions, or VIP Approval Certificate requests across browser restarts.
                </p>
              </div>
              <form onSubmit={handleLookupOrders} className="flex flex-col sm:flex-row gap-2 text-xs">
                <input
                  type="email"
                  required
                  value={lookupEmail}
                  onChange={(e) => setLookupEmail(e.target.value)}
                  placeholder="Checkout / applicant email"
                  className="flex-1 px-3 py-2 border border-[#EAEAEA] rounded-lg bg-white"
                />
                <input
                  type="text"
                  required
                  minLength={4}
                  value={lookupRef}
                  onChange={(e) => setLookupRef(e.target.value)}
                  placeholder="Order #, Payment Request ID, Bitcoin txID, or VIP Request ID"
                  className="flex-1 px-3 py-2 border border-[#EAEAEA] rounded-lg bg-white font-mono"
                />
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="px-4 py-2 bg-[#111111] text-white font-semibold rounded-lg disabled:opacity-50"
                >
                  {lookupLoading ? 'Searching…' : 'Look Up'}
                </button>
              </form>
              {lookupError && <p className="text-xs text-red-700">{lookupError}</p>}

              {lookupResult && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 text-xs">
                  {lookupResult.orders.map((ord) => (
                    <div key={ord.id} className="p-3 bg-white border border-[#EAEAEA] rounded-xl space-y-1">
                      <p className="font-bold text-[#111111]">Order {ord.orderNumber} · {ord.status.toUpperCase()}</p>
                      <p className="text-[#717171]">{ord.eventTitle}</p>
                      <p className="font-mono text-[#111111]">{formatPrice(ord.totalCents, ord.currency)}</p>
                    </div>
                  ))}
                  {lookupResult.paymentRequests.map((pr) => (
                    <div key={pr.id} className="p-3 bg-white border border-[#EAEAEA] rounded-xl space-y-1">
                      <p className="font-bold text-[#111111]">Manual Payment ({pr.payment_method.replaceAll('_', ' ')})</p>
                      <p className="font-mono text-[11px] text-[#717171]">{pr.id}</p>
                      <p className="uppercase font-semibold text-[#315EFB]">Status: {String(pr.status).replaceAll('_', ' ')}</p>
                    </div>
                  ))}
                  {lookupResult.bitcoinSubmissions.map((btc) => (
                    <div key={btc.id} className="p-3 bg-white border border-[#EAEAEA] rounded-xl space-y-1">
                      <p className="font-bold text-[#111111]">Bitcoin Submission · {Number(btc.btc_amount).toFixed(8)} BTC</p>
                      <p className="font-mono text-[11px] text-[#717171] truncate">{btc.transaction_id}</p>
                      <p className="uppercase font-semibold text-[#315EFB]">Status: {btc.status}</p>
                    </div>
                  ))}
                  {lookupResult.vipRequests.map((vr) => (
                    <div key={vr.id} className="p-3 bg-white border border-[#EAEAEA] rounded-xl space-y-1">
                      <p className="font-bold text-[#111111]">VIP Approval Certificate · {vr.celebrityName}</p>
                      <p className="font-mono text-[11px] text-[#717171]">{vr.id}</p>
                      <p className="uppercase font-semibold text-[#315EFB]">Status: {vr.status.replaceAll('_', ' ')}</p>
                      {vr.adminNote && <p className="text-[#717171]">Note: {vr.adminNote}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {displayTickets.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <Ticket className="w-8 h-8 text-[#717171] mx-auto" />
                <h3 className="text-base font-bold text-[#111111]">No active passes loaded</h3>
                <p className="text-xs text-[#717171]">Sign in or use Order & Request Lookup above to view verified passes.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {displayTickets.map(ticket => (
                  <div
                    key={ticket.id}
                    onClick={() => setInspectingTicket(ticket)}
                    className="group cursor-pointer bg-white border border-[#EAEAEA] rounded-2xl p-5 hover:border-slate-300 hover:shadow-xs transition-all space-y-4"
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-[#EAEAEA]">
                      <span className="text-[11px] font-mono font-bold text-[#111111]">#{ticket.ticketNumber}</span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded capitalize ${
                          ticket.status === 'valid'
                            ? 'bg-emerald-50 text-emerald-700'
                            : ticket.status === 'checked_in'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {ticket.status.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h4 className="text-base font-bold text-[#111111] group-hover:text-[#315EFB] transition-colors line-clamp-1">
                        {ticket.eventTitle}
                      </h4>
                      <p className="text-xs text-[#717171]">
                        {formatDate(ticket.eventDate)} at {formatTime(ticket.eventDate)}
                      </p>
                      <p className="text-xs text-[#717171]">{ticket.venueName} · {ticket.city}</p>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-[#717171] block">Tier</span>
                        <span className="font-semibold text-[#111111]">{ticket.ticketTypeName}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#315EFB]">
                        <span>View Digital Pass</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {currentView === 'scanner' && <StaffScannerView events={events} />}

        {currentView === 'organizer' && (
          <OrganizerPortal
            categories={categories}
            venues={venues}
            currency={currency}
            userEmail={currentUser?.email}
          />
        )}

        {currentView === 'admin' && (
          <AdminPortal
            events={events}
            currency={currency}
            userEmail={currentUser?.email}
            onRefreshEvents={loadPlatformData}
            onRefreshVip={loadVipData}
          />
        )}
      </main>

      <Footer
        onOpenPolicy={(p) => setActivePolicyModal(p)}
        onNavigateCategory={(cat) => handleNavigate('discover', cat)}
        onBecomeOrganizer={() => {
          if (currentUser?.role === 'organizer' || currentUser?.role === 'admin') {
            setCurrentView('organizer');
          } else if (import.meta.env.DEV) {
            handleRoleChange('organizer');
          } else {
            setShowAuthModal(true);
          }
        }}
      />

      {showCheckoutModal && activeReservation && (
        <CheckoutModal
          reservation={activeReservation}
          defaultName={currentUser?.fullName}
          defaultEmail={currentUser?.email}
          onPendingPayment={() => setHasPendingPaymentRequest(true)}
          onClose={() => {
            setShowCheckoutModal(false);
            if (activeReservation && !hasPendingPaymentRequest) {
              api.releaseReservation(activeReservation.id).catch(console.error);
            }
            setActiveReservation(null);
          }}
          onSuccess={handleOrderSuccess}
        />
      )}

      {selectedVipForRequest && (
        <VipRequestModal
          experience={selectedVipForRequest}
          currency={currency}
          defaultName={currentUser?.fullName}
          defaultEmail={currentUser?.email}
          onClose={() => setSelectedVipForRequest(null)}
        />
      )}

      {showAuthModal && (
        <CustomerAuthModal
          onClose={() => setShowAuthModal(false)}
          onSuccess={handleAuthSuccess}
        />
      )}

      {inspectingTicket && (
        <TicketDetailModal
          ticket={inspectingTicket}
          onClose={() => setInspectingTicket(null)}
          onTransfer={(tkt) => {
            setTransferringTicket(tkt);
            setInspectingTicket(null);
          }}
          onRefund={(tkt) => {
            setRefundingTicket(tkt);
            setInspectingTicket(null);
          }}
        />
      )}

      {transferringTicket && (
        <TransferModal
          ticket={transferringTicket}
          onClose={() => setTransferringTicket(null)}
          onSuccess={(updated) => {
            setTransferringTicket(null);
            setTickets(prev => prev.map(t => t.id === updated.id ? updated : t));
            setInspectingTicket(updated);
          }}
        />
      )}

      {refundingTicket && (
        <RefundModal
          ticket={refundingTicket}
          onClose={() => setRefundingTicket(null)}
          onSuccess={() => {
            setRefundingTicket(null);
            loadPlatformData();
          }}
        />
      )}

      {activePolicyModal && (
        <PoliciesModal
          policyType={activePolicyModal}
          onClose={() => setActivePolicyModal(null)}
        />
      )}

      {showAdminClaimModal && (
        <AdminClaimModal
          onClose={() => setShowAdminClaimModal(false)}
          onSuccess={() => {
            setUserRole('admin');
            setCurrentView('admin');
            setShowAdminClaimModal(false);
          }}
        />
      )}
    </div>
  );
}