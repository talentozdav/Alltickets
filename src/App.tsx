import React, { useState, useEffect } from 'react';
import {
  Search,
  MapPin,
  Calendar,
  Clock,
  ShieldCheck,
  Ticket,
  ChevronRight,
  ArrowRight,
  Sparkles,
  Film,
  Music,
  Star,
  Check,
  Share2,
  AlertCircle,
  SlidersHorizontal,
  Mail,
  Download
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
  UserRole
} from './types';
import { api } from './lib/api';
import { formatPrice, formatDate, formatTime } from './lib/formatters';

export default function App() {
  // Navigation & Global Context
  const [currentView, setCurrentView] = useState<'home' | 'discover' | 'event-detail' | 'wallet' | 'scanner' | 'organizer' | 'admin'>('home');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [selectedCity, setSelectedCity] = useState<string>('all');
  const [userRole, setUserRole] = useState<UserRole>('customer');

  // Core Data
  const [categories, setCategories] = useState<EventCategory[]>([]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [tickets, setTickets] = useState<DigitalTicket[]>([]);

  // Discovery Filter State
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('popular');
  const [filterSeatedOnly, setFilterSeatedOnly] = useState<boolean>(false);

  // Event Detail Purchase State
  const [selectedTicketTypeQuantities, setSelectedTicketTypeQuantities] = useState<{ [ticketTypeId: string]: number }>({});
  const [selectedSeats, setSelectedSeats] = useState<Seat[]>([]);
  const [activeReservation, setActiveReservation] = useState<ReservationHold | null>(null);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [isReserving, setIsReserving] = useState(false);

  // Modals
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [showAdminClaimModal, setShowAdminClaimModal] = useState(false);
  const [inspectingTicket, setInspectingTicket] = useState<DigitalTicket | null>(null);
  const [transferringTicket, setTransferringTicket] = useState<DigitalTicket | null>(null);
  const [refundingTicket, setRefundingTicket] = useState<DigitalTicket | null>(null);
  const [activePolicyModal, setActivePolicyModal] = useState<'terms' | 'privacy' | 'refund' | 'transfer' | 'organizer' | null>(null);
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [gdprMessage, setGdprMessage] = useState<string | null>(null);

  const handleRoleChange = async (role: UserRole) => {
    if (role === 'admin') {
      setShowAdminClaimModal(true);
      return;
    }
    try {
      const res = await api.switchRole(role);
      setUserRole(res.profile.role);
      if (role === 'organizer') setCurrentView('organizer');
      else if (role === 'staff') setCurrentView('scanner');
      else if (role === 'customer') setCurrentView('wallet');
    } catch (err) {
      console.error('Failed to switch role session:', err);
    }
  };

  // Initial Data Load
  useEffect(() => {
    loadPlatformData();
  }, [selectedCity, selectedCategory, searchQuery, sortBy, filterSeatedOnly]);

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

  const handleNavigate = (view: string, filterCat?: string) => {
    if (view === 'vip-pricing') {
      setCurrentView('home');
      window.setTimeout(() => {
        document.getElementById('a-list-vip-pricing')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
      return;
    }
    if (filterCat) {
      setSelectedCategory(filterCat);
    }
    setCurrentView(view as any);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectEvent = (event: EventItem) => {
    setSelectedEvent(event);
    setSelectedSeats([]);
    // Default first ticket type with 1 quantity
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
    setSelectedSeats(prev => {
      const exists = prev.some(s => s.id === seat.id);
      if (exists) {
        return prev.filter(s => s.id !== seat.id);
      } else {
        if (prev.length >= 6) {
          alert('Maximum 6 seats per transaction.');
          return prev;
        }
        return [...prev, seat];
      }
    });
  };

  // Start Reservation Hold & Open Checkout Modal
  const handleStartCheckout = async () => {
    setPurchaseError('Ticket sales are temporarily paused while we complete a platform upgrade. You can still explore events; no payment will be taken.');
  };

  const handleOrderSuccess = (order: Order, newTickets: DigitalTicket[]) => {
    setShowCheckoutModal(false);
    setActiveReservation(null);
    setTickets(prev => [...newTickets, ...prev]);
    // Automatically open the first ticket pass for the user
    if (newTickets.length > 0) {
      setInspectingTicket(newTickets[0]);
    }
    setCurrentView('wallet');
  };

  const handleNewsletterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newsletterEmail.trim()) {
      setNewsletterSubscribed(true);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#111111]">
      
      {/* Universal Navigation Header */}
      <Navbar
        currentView={currentView}
        onNavigate={handleNavigate}
        currency={currency}
        onCurrencyChange={setCurrency}
        selectedCity={selectedCity}
        onCityChange={setSelectedCity}
        userRole={userRole}
        onRoleChange={handleRoleChange}
        ticketCount={tickets.filter(t => t.status === 'valid').length}
      />

      {/* MAIN VIEW SWITCHER */}
      <main className="flex-1">

        {/* 1. HOMEPAGE */}
        {currentView === 'home' && (
          <div className="space-y-16">
            
            {/* Hero Section */}
            <section className="relative bg-black text-white overflow-hidden">
              <div className="absolute inset-0 z-0">
                <img
                  src="/src/assets/images/hero_stadium_concert_1796004031787.jpg"
                  alt="Stadium Concert Atmosphere"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-50 scale-102"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
              </div>

              <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 sm:py-32 flex flex-col items-center text-center space-y-8">
                
                <div className="space-y-4 max-w-3xl">
                  {/* Clean unboxed kicker with dot separator */}
                  <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-widest text-slate-300">
                    <span>United States & Europe</span>
                    <span aria-hidden="true">·</span>
                    <span>Verified Official Inventory</span>
                  </div>

                  <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white leading-tight" style={{ textWrap: 'balance' }}>
                    Every experience. One destination.
                  </h1>

                  <p className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
                    Discover, reserve, and manage verified digital passes for world tours, luxury cinema premieres, and intimate celebrity encounters.
                  </p>
                </div>

                {/* Primary Search Bar */}
                <div className="w-full max-w-2xl bg-white p-2 rounded-2xl shadow-2xl flex flex-col sm:flex-row items-center gap-2 border border-slate-200">
                  <div className="relative flex-1 w-full flex items-center pl-3">
                    <Search className="w-4 h-4 text-[#717171] shrink-0" />
                    <input
                      type="text"
                      placeholder="Search artists, movies, shows, or venues..."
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

            {/* Quick Category Navigation Strip */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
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

            {/* Featured / Trending Events */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111111]">
                    Trending Experiences
                  </h2>
                  <p className="text-xs text-[#717171] mt-0.5">
                    Highest demand tickets across London, New York, Paris, and Berlin.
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

            {/* Spotlight Showcase: Cinema Screening Architecture */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="bg-slate-900 rounded-3xl overflow-hidden border border-slate-800 text-white grid grid-cols-1 lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-between space-y-6">
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#315EFB]">
                      <span>Cinema & Screenings</span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span>Auditorium Seating Engine</span>
                    </div>

                    <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                      Gala Premiere: "The Glass Horizon" (70mm Laser)
                    </h3>

                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-xl">
                      Experience state-of-the-art interactive cinema booking. Select your reserved velvet recliner, verify real-time seat lock availability, and enjoy uncompressed Dolby Atmos sound at The Royal Lumière Cinema in London.
                    </p>
                  </div>

                  <div className="pt-2 flex flex-wrap items-center gap-4">
                    <button
                      onClick={() => {
                        const cinemaEvent = events.find(e => e.categorySlug === 'cinema') || events[0];
                        handleSelectEvent(cinemaEvent);
                      }}
                      className="py-3 px-6 bg-[#315EFB] hover:bg-[#254bd6] text-white text-xs font-semibold rounded-xl transition-colors shadow-sm"
                    >
                      Select Cinema Seats & Showtimes
                    </button>
                    <span className="text-xs font-mono text-slate-400">
                      Standard, Club & VIP Motorized Recliners
                    </span>
                  </div>
                </div>

                <div className="lg:col-span-5 relative min-h-[280px]">
                  <img
                    src="/src/assets/images/cinema_film_premiere_1796004031092.jpg"
                    alt="Cinema Premiere"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </section>

            {/* VIP & Celebrity Backstage Lounge Spotlight */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="bg-slate-50 border border-[#EAEAEA] rounded-3xl p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 relative aspect-square sm:aspect-[4/3] rounded-2xl overflow-hidden shadow-xs">
                  <img
                    src="/src/assets/images/celebrity_vip_lounge_1796004032515.jpg"
                    alt="Celebrity VIP Lounge"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="lg:col-span-7 space-y-6">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#315EFB]">
                      <span>VIP & Backstage</span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span>Limited Capacity Access</span>
                    </div>

                    <h3 className="text-2xl sm:text-3xl font-bold text-[#111111]">
                      VIP Approval Certificates with Documented Authenticity
                    </h3>

                    <p className="text-xs sm:text-sm text-[#717171] leading-relaxed">
                      Every VIP Approval Certificate listing is reviewed for documented authorization before it is presented as an exclusive experience. Approved benefits may include professional studio portraiture, signed memorabilia, and limited-capacity artist experiences.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3.5 bg-white border border-[#EAEAEA] rounded-xl space-y-1">
                      <span className="font-semibold text-[#111111] block">Identity Verified</span>
                      <p className="text-[#717171]">Verified artist authorization before ticket sales commence.</p>
                    </div>
                    <div className="p-3.5 bg-white border border-[#EAEAEA] rounded-xl space-y-1">
                      <span className="font-semibold text-[#111111] block">Secure Concierge</span>
                      <p className="text-[#717171]">Dedicated on-site host and priority gate check-in.</p>
                    </div>
                  </div>

                  <button
                    onClick={() => handleNavigate('discover', 'celebrity-experiences')}
                    className="py-2.5 px-5 bg-[#111111] hover:bg-black text-white text-xs font-semibold rounded-xl transition-colors"
                  >
                    View Exclusive Experiences
                  </button>
                </div>
              </div>
            </section>

            {/* A-list VIP pricing guide */}
            <section id="a-list-vip-pricing" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 scroll-mt-24">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-widest text-[#315EFB]">A-list spotlight · VIP Approval Certificates</div>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]">Exceptional access. Clear price guidance.</h2>
                  <p className="text-sm text-[#717171] max-w-2xl">Explore proposed starting-price guides for premium celebrity experiences. These are AllTickets planning estimates—not artist-published prices or confirmed offers. Editorial portraits are credited to their photographers and do not imply celebrity endorsement or confirmed availability.</p>
                </div>
                <span className="text-xs text-[#717171]">Indicative USD · per guest</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  { name: 'Taylor Swift', price: '$2,500', type: 'Global music icon' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Taylor_swift.jpg&width=640', imageCredit: 'Emazasm · CC BY 4.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Taylor_swift.jpg', imageLicense: 'CC BY 4.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
                  { name: 'Beyoncé', price: '$3,000', type: 'Global music icon' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Beyonce.jpg&width=640', imageCredit: 'Jen Keys · Public domain', imageSource: 'https://commons.wikimedia.org/wiki/File:Beyonce.jpg', imageLicense: 'Public domain', imageLicenseUrl: 'https://creativecommons.org/publicdomain/mark/1.0/' },
                  { name: 'Rihanna', price: '$2,500', type: 'Music & culture icon' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Rihanna.png&width=640', imageCredit: 'Paweł7 · CC BY-SA 4.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Rihanna.png', imageLicense: 'CC BY-SA 4.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                  { name: 'Drake', price: '$2,000', type: 'Global recording artist' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Drake_(45184).jpg&width=640', imageCredit: 'Wikimedia Commons contributor · license details', imageSource: 'https://commons.wikimedia.org/wiki/File:Drake_(45184).jpg', imageLicense: 'See source page', imageLicenseUrl: 'https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia' },
                  { name: 'Adele', price: '$2,000', type: 'Award-winning vocalist' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Adele_2016.jpg&width=640', imageCredit: 'Marc E. · CC BY 2.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Adele_2016.jpg', imageLicense: 'CC BY 2.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by/2.0/' },
                  { name: 'Lionel Messi', price: '$5,000', type: 'Global sports icon' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Lionel_Messi.jpg&width=640', imageCredit: 'AtilaTheHun · CC BY 2.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Lionel_Messi.jpg', imageLicense: 'CC BY 2.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by/2.0/' },
                  { name: 'Dwayne Johnson', price: '$2,500', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Dwayne_Johnson-1809.jpg&width=640', imageCredit: 'Harald Krichel / WikiPortraits · CC BY-SA 4.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Dwayne_Johnson-1809.jpg', imageLicense: 'CC BY-SA 4.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                  { name: 'Zendaya', price: '$1,500', type: 'Film & fashion' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Zendaya-byPhilipRomano2.jpg&width=640', imageCredit: 'Philip Romano · CC BY-SA 4.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Zendaya-byPhilipRomano2.jpg', imageLicense: 'CC BY-SA 4.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                  { name: 'Leonardo DiCaprio', price: '$3,000', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Leonardo_DiCaprio.jpg&width=640', imageCredit: 'Greg Hernandez · CC BY 2.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Leonardo_DiCaprio.jpg', imageLicense: 'CC BY 2.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by/2.0/' },
                  { name: 'Scarlett Johansson', price: '$3,000', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Scarlett_Johansson-8596.jpg&width=640', imageCredit: 'Harald Krichel / WikiPortraits · CC BY-SA 4.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Scarlett_Johansson-8596.jpg', imageLicense: 'CC BY-SA 4.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                  { name: 'Keanu Reeves', price: '$2,000', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Keanu_Reeves_at_TIFF_2025_01.jpg&width=640', imageCredit: 'Gabriel Hutchinson / WikiPortraits · CC BY-SA 4.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Keanu_Reeves_at_TIFF_2025_01.jpg', imageLicense: 'CC BY-SA 4.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                  { name: 'Brad Pitt', price: '$3,000', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Brad_Pitt_2008.jpg&width=640', imageCredit: 'Blake Nelson Boyd · Wikimedia permission archive', imageSource: 'https://commons.wikimedia.org/wiki/File:Brad_Pitt_2008.jpg', imageLicense: 'Permission recorded on Commons', imageLicenseUrl: 'https://commons.wikimedia.org/wiki/Commons:Volunteer_Response_Team' },
                  { name: 'Angelina Jolie', price: '$2,500', type: 'Film & humanitarian' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/AngelinaJolie.jpg&width=640', imageCredit: 'Angelina Jolie · CC0 1.0', imageSource: 'https://commons.wikimedia.org/wiki/File:AngelinaJolie.jpg', imageLicense: 'CC0 1.0', imageLicenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' },
                  { name: 'Tom Cruise', price: '$3,500', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Tom_Cruise_during_the_2025_Cannes_Film_Festival_01.jpg&width=640', imageCredit: 'Gabriel Hutchinson / WikiPortraits · CC BY-SA 4.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Tom_Cruise_during_the_2025_Cannes_Film_Festival_01.jpg', imageLicense: 'CC BY-SA 4.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                  { name: 'Robert Downey Jr.', price: '$2,500', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Robert_Downey%2C_Jr.jpg&width=640', imageCredit: 'KabanDanish · CC BY-SA 4.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Robert_Downey%2C_Jr.jpg', imageLicense: 'CC BY-SA 4.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                  { name: 'Chris Hemsworth', price: '$2,000', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Chris_Hemsworth.jpg&width=640', imageCredit: 'Ronald Woan · CC BY-SA 2.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Chris_Hemsworth.jpg', imageLicense: 'CC BY-SA 2.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/' },
                  { name: 'Jennifer Lawrence', price: '$2,000', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Jennifer_Lawrence.jpg&width=640', imageCredit: 'Gage Skidmore · CC BY-SA 2.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Jennifer_Lawrence.jpg', imageLicense: 'CC BY-SA 2.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/' },
                  { name: 'Will Smith', price: '$2,500', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Will_Smith.jpg&width=640', imageCredit: 'Alan Light · CC BY 2.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Will_Smith.jpg', imageLicense: 'CC BY 2.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by/2.0/' },
                  { name: 'Ariana Grande', price: '$2,500', type: 'Global recording artist' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/ArianaGrande-byPhilipRomano3.jpg&width=640', imageCredit: 'Philip Romano · CC BY-SA 4.0', imageSource: 'https://commons.wikimedia.org/wiki/File:ArianaGrande-byPhilipRomano3.jpg', imageLicense: 'CC BY-SA 4.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                  { name: 'Ed Sheeran', price: '$1,500', type: 'Global recording artist' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Ed_Sheeran.jpg&width=640', imageCredit: 'Atlantic Records (UK) · CC BY 3.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Ed_Sheeran.jpg', imageLicense: 'CC BY 3.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by/3.0/' },
                  { name: 'Billie Eilish', price: '$1,500', type: 'Global recording artist' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Billie_Eilish_portrait.jpg&width=640', imageCredit: 'ManoSolo13241324 · CC BY-SA 4.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Billie_Eilish_portrait.jpg', imageLicense: 'CC BY-SA 4.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                  { name: 'Cristiano Ronaldo', price: '$5,000', type: 'Global sports icon' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Cristiano_Ronaldo.jpg&width=640', imageCredit: 'AtilaTheHun · CC BY 2.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Cristiano_Ronaldo.jpg', imageLicense: 'CC BY 2.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by/2.0/' },
                  { name: 'Margot Robbie', price: '$2,500', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Margot_Robbie.jpg&width=640', imageCredit: 'Eva Rinaldi · CC BY-SA 2.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Margot_Robbie.jpg', imageLicense: 'CC BY-SA 2.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/' },
                  { name: 'Ryan Reynolds', price: '$2,500', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Ryan_reynolds.jpg&width=640', imageCredit: 'Bananaa88 · Public domain dedication', imageSource: 'https://commons.wikimedia.org/wiki/File:Ryan_reynolds.jpg', imageLicense: 'Public domain', imageLicenseUrl: 'https://creativecommons.org/publicdomain/mark/1.0/' },
                  { name: 'Emma Watson', price: '$2,000', type: 'Film & culture' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Emma_Watson.JPG&width=640', imageCredit: 'Vári Zsolt · Wikimedia permission archive', imageSource: 'https://commons.wikimedia.org/wiki/File:Emma_Watson.JPG', imageLicense: 'Permission recorded on Commons', imageLicenseUrl: 'https://commons.wikimedia.org/wiki/Commons:Volunteer_Response_Team' },
                  { name: 'Cillian Murphy', price: '$2,000', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Cillianmurphy.jpg&width=640', imageCredit: 'Mirka · CC BY-SA 3.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Cillianmurphy.jpg', imageLicense: 'CC BY-SA 3.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/' },
                  { name: 'Timothée Chalamet', price: '$2,500', type: 'Film & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Timoth%C3%A9e_Chalamet_2026.jpg&width=640', imageCredit: 'ManoSolo13241324 · CC0 1.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Timoth%C3%A9e_Chalamet_2026.jpg', imageLicense: 'CC0 1.0', imageLicenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' },
                  { name: 'Lady Gaga', price: '$3,000', type: 'Music & entertainment' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Lady_Gaga.jpg&width=640', imageCredit: 'Geschiedenisnerd · CC0 1.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Lady_Gaga.jpg', imageLicense: 'CC0 1.0', imageLicenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' },
                  { name: 'Harry Styles', price: '$3,000', type: 'Global recording artist' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/HarryStyles2023.jpg&width=640', imageCredit: 'Raph_PH · CC BY-SA 4.0', imageSource: 'https://commons.wikimedia.org/wiki/File:HarryStyles2023.jpg', imageLicense: 'CC BY-SA 4.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                  { name: 'Dua Lipa', price: '$2,500', type: 'Global recording artist' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/DuaLipa.jpg&width=640', imageCredit: 'Raph_PH · CC BY-SA 4.0', imageSource: 'https://commons.wikimedia.org/wiki/File:DuaLipa.jpg', imageLicense: 'CC BY-SA 4.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                  { name: 'Bad Bunny', price: '$2,500', type: 'Global recording artist' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Bad_Bunny.jpg&width=640', imageCredit: 'Telemedellín+ · CC BY 3.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Bad_Bunny.jpg', imageLicense: 'CC BY 3.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by/3.0/' },
                  { name: 'Lewis Hamilton', price: '$4,000', type: 'Global sports icon' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Lewis_Hamilton_portrait.jpg&width=640', imageCredit: 'Ben Novakovic · CC BY-SA 2.0', imageSource: 'https://commons.wikimedia.org/wiki/File:Lewis_Hamilton_portrait.jpg', imageLicense: 'CC BY-SA 2.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/' },
                  { name: 'LeBron James', price: '$4,000', type: 'Global sports icon' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/LeBron_James.jpg&width=640', imageCredit: 'chrischappelear · CC BY 2.0', imageSource: 'https://commons.wikimedia.org/wiki/File:LeBron_James.jpg', imageLicense: 'CC BY 2.0', imageLicenseUrl: 'https://creativecommons.org/licenses/by/2.0/' },
                  { name: 'Serena Williams', price: '$3,000', type: 'Global sports icon' , image: 'https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Serena_Williams.jpg&width=640', imageCredit: 'Cdpache · GFDL 1.2+', imageSource: 'https://commons.wikimedia.org/wiki/File:Serena_Williams.jpg', imageLicense: 'GFDL 1.2+', imageLicenseUrl: 'https://www.gnu.org/licenses/fdl-1.3.html' },
                ].map((artist: { name: string; price: string; type: string; image?: string; imageCredit?: string; imageSource?: string; imageLicense?: string; imageLicenseUrl?: string }) => (
                  <article key={artist.name} className="rounded-2xl border border-[#EAEAEA] bg-white overflow-hidden flex flex-col gap-3">
                    {artist.image ? (
                      <>
                        <img
                          src={artist.image}
                          alt={artist.name}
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
                          {artist.name.split(' ').map((part: string) => part[0]).slice(0, 2).join('')}
                        </div>
                      </>
                    ) : (
                      <div className="w-full h-56 bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center text-3xl font-bold text-slate-400">{artist.name.split(' ').map((part: string) => part[0]).slice(0, 2).join('')}</div>
                    )}
                    <div className="p-5 pt-2 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-[#111111]">{artist.name}</h3>
                        <p className="text-xs text-[#717171] mt-1">{artist.type}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700">A-list</span>
                    </div>
                    <div className="pt-3 border-t border-slate-100">
                      <div className="text-[10px] uppercase tracking-wider text-[#717171]">Proposed guide from</div>
                      <div className="text-2xl font-bold tracking-tight text-[#111111]">{artist.price}<span className="text-xs font-medium text-[#717171]"> / guest</span></div>
                    </div>
                    <div className="text-xs text-amber-800 bg-amber-50 rounded-lg p-3 leading-relaxed">
                      Planning estimate only — not an artist-published price or confirmed offer. Enquiry only; subject to written artist/management authorization, date availability and final terms. No access is guaranteed.
                    </div>
                    {artist.imageCredit && <p className="text-[10px] text-slate-500">Photo: <a href={artist.imageSource} target="_blank" rel="noreferrer" className="underline">{artist.imageCredit}</a> · <a href={artist.imageLicenseUrl} target="_blank" rel="noreferrer" className="underline">{artist.imageLicense}</a></p>}
                    </div>
                  </article>
                ))}
              </div>
              <p className="text-[11px] text-[#717171] leading-relaxed">Pricing guide last reviewed 4 December 2026. All figures are proposed marketplace estimates for planning and must be replaced with an authorized offer before any listing is marked available or sold.</p>
            </section>

            {/* Organizer Partnership CTA Banner */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="bg-white border border-[#EAEAEA] rounded-2xl p-8 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xs">
                <div className="space-y-2 max-w-xl">
                  <h3 className="text-xl font-bold text-[#111111]">
                    Sell tickets with AllTickets Marketplace
                  </h3>
                  <p className="text-xs text-[#717171] leading-relaxed">
                    Join premier European and US event producers. Enjoy 100% transparent 5% platform fees, automated Stripe Connect settlement, and real-time gate validation.
                  </p>
                </div>

                <button
                  onClick={() => {
                    setUserRole('organizer');
                    setCurrentView('organizer');
                  }}
                  className="py-3 px-6 bg-[#315EFB] hover:bg-[#254bd6] text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shadow-xs"
                >
                  Access Organizer Portal
                </button>
              </div>
            </section>

            {/* Newsletter Subscription */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="bg-slate-50 border border-[#EAEAEA] rounded-2xl p-8 text-center max-w-xl mx-auto space-y-4">
                <h3 className="text-lg font-bold text-[#111111]">
                  Stay ahead of premiere releases
                </h3>
                <p className="text-xs text-[#717171]">
                  Receive early access notifications for high-demand stadium tours and cinema premieres.
                </p>

                {newsletterSubscribed ? (
                  <div className="p-3 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5">
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Thank you for subscribing to AllTickets updates!</span>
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
                    <button
                      type="submit"
                      className="py-2.5 px-5 bg-[#111111] hover:bg-black text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
                    >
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
            
            {/* Header & Search */}
            <div className="space-y-4 pb-6 border-b border-[#EAEAEA]">
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111111]">
                  Discover Events & Experiences
                </h1>
                <p className="text-xs text-[#717171] mt-1">
                  Search across verified concerts, cinema screenings, and exclusive fan encounters.
                </p>
              </div>

              {/* Filters Row */}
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

            {/* Results Grid */}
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

        {/* 3. DEDICATED EVENT DETAIL PAGE (PDP with Contiguous Purchase Module) */}
        {currentView === 'event-detail' && selectedEvent && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
            
            {/* Breadcrumb Navigation */}
            <div className="flex items-center gap-2 text-xs text-[#717171]">
              <button onClick={() => setCurrentView('home')} className="hover:text-[#111111]">Home</button>
              <span aria-hidden="true">/</span>
              <button onClick={() => handleNavigate('discover', selectedEvent.categorySlug)} className="hover:text-[#111111]">
                {selectedEvent.categoryName}
              </button>
              <span aria-hidden="true">/</span>
              <span className="text-[#111111] font-medium truncate max-w-xs">{selectedEvent.title}</span>
            </div>

            {/* Event Media Banner */}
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

            {/* Content & Contiguous Purchase Split Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              
              {/* Left Column: Event Details & Logistics */}
              <div className="lg:col-span-7 space-y-8">
                
                {/* Event Logistics Info Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 p-4 bg-slate-50 border border-[#EAEAEA] rounded-xl text-xs">
                  <div className="space-y-1">
                    <span className="text-[#717171] uppercase tracking-wider block font-semibold text-[10px]">Date & Time</span>
                    <p className="font-bold text-[#111111]">{formatDate(selectedEvent.startTime)}</p>
                    <p className="text-[#717171]">{formatTime(selectedEvent.startTime)} (Doors open {selectedEvent.doorsOpenTime ? formatTime(selectedEvent.doorsOpenTime) : '1h prior'})</p>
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

                {/* About Event */}
                <div className="space-y-3">
                  <h3 className="text-base font-bold text-[#111111]">About This Experience</h3>
                  <p className="text-xs sm:text-sm text-[#717171] leading-relaxed whitespace-pre-line">
                    {selectedEvent.description}
                  </p>
                </div>

                {/* Interactive Cinema Seating Engine (If Seated / Cinema Event) */}
                {selectedEvent.isSeated && selectedEvent.seatMap && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-bold text-[#111111]">Interactive Auditorium Seating</h3>
                      <span className="text-xs text-[#717171]">Auditorium 1 · Dolby Cinema</span>
                    </div>

                    <CinemaSeatPicker
                      seatMap={selectedEvent.seatMap}
                      currency={selectedEvent.currency}
                      selectedSeats={selectedSeats}
                      onToggleSeat={handleToggleCinemaSeat}
                    />
                  </div>
                )}

                {/* Event Policies */}
                {selectedEvent.policies && (
                  <div className="space-y-2 p-4 bg-slate-50 border border-slate-100 rounded-xl text-xs text-[#717171]">
                    <span className="font-semibold text-[#111111] block">Organizer Policies & Entry Rules</span>
                    <p>{selectedEvent.policies}</p>
                  </div>
                )}

              </div>

              {/* Right Column: Contiguous Purchase Module */}
              <div className="lg:col-span-5 sticky top-24">
                <div className="bg-white border border-[#EAEAEA] rounded-2xl p-6 shadow-sm space-y-6">
                  
                  <div className="flex items-center justify-between pb-4 border-b border-[#EAEAEA]">
                    <div>
                      <span className="text-xs text-[#717171] block">Admission Starting From</span>
                      <span className="text-2xl font-bold font-mono text-[#111111] tabular-nums">
                        {formatPrice(selectedEvent.startingPriceCents, selectedEvent.currency)}
                      </span>
                    </div>

                    <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 py-1 px-2.5 rounded-md border border-emerald-200">
                      Live Inventory
                    </span>
                  </div>

                  {/* Standard Tier Selector (if not seated cinema) */}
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
                                  {formatPrice(tier.priceCents, selectedEvent.currency)}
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
                                  <span className="font-mono font-semibold w-5 text-center tabular-nums">
                                    {currentQty}
                                  </span>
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

                  {/* Primary CTA */}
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
                      10-minute temporary inventory reservation lock enforced.
                    </p>
                  </div>

                </div>
              </div>

            </div>

          </div>
        )}

        {/* 4. CUSTOMER TICKET WALLET ("MY TICKETS") */}
        {currentView === 'wallet' && (
          <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#EAEAEA]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="p-2 bg-[#315EFB]/10 text-[#315EFB] rounded-lg">
                    <Ticket className="w-5 h-5" />
                  </span>
                  <h1 className="text-2xl font-bold tracking-tight text-[#111111]">
                    Digital Ticket Wallet
                  </h1>
                </div>
                <p className="text-xs text-[#717171] mt-1">
                  Alexander Wright (customer@alltickets.store) · Verified pass holder
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    try {
                      await api.exportUserData();
                      setGdprMessage('Personal data archive exported successfully per GDPR/CCPA.');
                      setTimeout(() => setGdprMessage(null), 4000);
                    } catch (e: any) {
                      alert(e.message || 'Export failed');
                    }
                  }}
                  className="py-2 px-3 border border-[#EAEAEA] rounded-xl hover:bg-slate-50 text-xs font-semibold text-[#111111] flex items-center gap-1.5"
                  title="Export personal data archive per GDPR / CCPA"
                >
                  <Download className="w-3.5 h-3.5 text-[#717171]" />
                  <span>Export Data</span>
                </button>

                <button
                  onClick={() => handleNavigate('discover')}
                  className="py-2 px-4 border border-[#EAEAEA] rounded-xl hover:bg-slate-50 text-xs font-semibold text-[#111111]"
                >
                  Browse More Events
                </button>
              </div>
            </div>

            {gdprMessage && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 rounded-xl flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{gdprMessage}</span>
              </div>
            )}

            {tickets.length === 0 ? (
              <div className="py-16 text-center space-y-3">
                <Ticket className="w-8 h-8 text-[#717171] mx-auto" />
                <h3 className="text-base font-bold text-[#111111]">Your ticket wallet is empty</h3>
                <p className="text-xs text-[#717171]">Browse upcoming concerts, movie screenings, or festivals.</p>
                <button
                  onClick={() => handleNavigate('discover')}
                  className="py-2.5 px-5 bg-[#315EFB] text-white text-xs font-semibold rounded-xl"
                >
                  Explore Events
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {tickets.map(ticket => (
                  <div
                    key={ticket.id}
                    onClick={() => setInspectingTicket(ticket)}
                    className="group cursor-pointer bg-white border border-[#EAEAEA] rounded-2xl p-5 hover:border-slate-300 hover:shadow-xs transition-all space-y-4"
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-[#EAEAEA]">
                      <span className="text-[11px] font-mono font-bold text-[#111111]">
                        #{ticket.ticketNumber}
                      </span>

                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded capitalize ${
                        ticket.status === 'valid' ? 'bg-emerald-50 text-emerald-700' :
                        ticket.status === 'checked_in' ? 'bg-blue-50 text-blue-700' :
                        'bg-red-50 text-red-700'
                      }`}>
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
                      <p className="text-xs text-[#717171]">
                        {ticket.venueName} · {ticket.city}
                      </p>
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

        {/* 5. STAFF SCANNER VIEW */}
        {currentView === 'scanner' && (
          <StaffScannerView events={events} />
        )}

        {/* 6. ORGANIZER PORTAL */}
        {currentView === 'organizer' && (
          <OrganizerPortal
            categories={categories}
            venues={venues}
            currency={currency}
          />
        )}

        {/* 7. ADMIN PORTAL */}
        {currentView === 'admin' && (
          <AdminPortal
            events={events}
            currency={currency}
            onRefreshEvents={loadPlatformData}
          />
        )}

      </main>

      {/* Global International Footer */}
      <Footer
        onOpenPolicy={(p) => setActivePolicyModal(p)}
        onNavigateCategory={(cat) => handleNavigate('discover', cat)}
        onBecomeOrganizer={() => {
          setUserRole('organizer');
          setCurrentView('organizer');
        }}
      />

      {/* MODALS */}
      {showCheckoutModal && activeReservation && (
        <CheckoutModal
          reservation={activeReservation}
          onClose={() => {
            setShowCheckoutModal(false);
            if (activeReservation) {
              api.releaseReservation(activeReservation.id).catch(console.error);
              setActiveReservation(null);
            }
          }}
          onSuccess={handleOrderSuccess}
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
