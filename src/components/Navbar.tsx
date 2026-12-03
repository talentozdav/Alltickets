import React, { useState } from 'react';
import {
  Ticket,
  MapPin,
  Globe,
  User,
  Shield,
  Briefcase,
  QrCode,
  Menu,
  X,
  ChevronDown,
  Star
} from 'lucide-react';
import { CurrencyCode, UserRole } from '../types';

interface NavbarProps {
  currentView: string;
  onNavigate: (view: string, filterCategory?: string) => void;
  currency: CurrencyCode;
  onCurrencyChange: (c: CurrencyCode) => void;
  selectedCity: string;
  onCityChange: (city: string) => void;
  userRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  ticketCount: number;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onNavigate,
  currency,
  onCurrencyChange,
  selectedCity,
  onCityChange,
  userRole,
  onRoleChange,
  ticketCount,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [roleDropdownOpen, setRoleDropdownOpen] = useState(false);
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);

  const cities = [
    { id: 'all', label: 'All Cities' },
    { id: 'New York', label: 'New York, US' },
    { id: 'London', label: 'London, UK' },
    { id: 'Paris', label: 'Paris, FR' },
    { id: 'Berlin', label: 'Berlin, DE' },
    { id: 'Los Angeles', label: 'Los Angeles, US' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#EAEAEA]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        
        {/* ZONE 1: Brand Wordmark */}
        <button
          onClick={() => {
            onNavigate('home');
            setMobileMenuOpen(false);
          }}
          className="text-left group flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <span className="text-xl font-bold tracking-tight text-[#111111]">
            AllTickets<span className="text-[#315EFB]">.store</span>
          </span>
        </button>

        {/* ZONE 2: 4-5 Concise Navigation Links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#717171]">
          <button
            onClick={() => onNavigate('discover', 'concerts')}
            className={`hover:text-[#111111] transition-colors whitespace-nowrap shrink-0 ${
              currentView === 'discover' ? 'text-[#111111]' : ''
            }`}
          >
            Concerts
          </button>
          <button
            onClick={() => onNavigate('discover', 'cinema')}
            className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0"
          >
            Cinema
          </button>
          <button
            onClick={() => onNavigate('discover', 'celebrity-experiences')}
            className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0"
          >
            Experiences
          </button>
          <button
            onClick={() => onNavigate('discover', 'festivals')}
            className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0"
          >
            Festivals
          </button>
          <button
            onClick={() => onNavigate('discover', 'all')}
            className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0"
          >
            Discover
          </button>
          <button
            onClick={() => onNavigate('vip-pricing')}
            className="hover:text-[#315EFB] transition-colors whitespace-nowrap shrink-0 font-semibold text-[#315EFB]"
          >
            A-list VIP
          </button>
        </nav>

        {/* ZONE 3: Primary Action & Quick Tools */}
        <div className="flex items-center gap-3 shrink-0">
          
          {/* Location Selector */}
          <div className="relative hidden lg:block">
            <button
              onClick={() => {
                setLocationDropdownOpen(!locationDropdownOpen);
                setRoleDropdownOpen(false);
              }}
              className="flex items-center gap-1.5 text-xs font-medium text-[#111111] py-1.5 px-2.5 rounded-lg border border-[#EAEAEA] hover:border-slate-300 transition-colors whitespace-nowrap"
              title="Filter by City"
            >
              <MapPin className="w-3.5 h-3.5 text-[#717171]" />
              <span>{selectedCity === 'all' ? 'All Locations' : selectedCity}</span>
              <ChevronDown className="w-3 h-3 text-[#717171]" />
            </button>
            {locationDropdownOpen && (
              <div className="absolute right-0 mt-1.5 w-44 bg-white border border-[#EAEAEA] rounded-xl shadow-lg py-1 z-50">
                {cities.map(c => (
                  <button
                    key={c.id}
                    onClick={() => {
                      onCityChange(c.id);
                      setLocationDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2 text-xs font-medium hover:bg-slate-50 transition-colors ${
                      selectedCity === c.id ? 'text-[#315EFB] font-semibold' : 'text-[#111111]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Currency Switcher */}
          <div className="hidden sm:flex items-center border border-[#EAEAEA] rounded-lg p-0.5 text-xs font-semibold">
            {(['USD', 'EUR', 'GBP'] as CurrencyCode[]).map(c => (
              <button
                key={c}
                onClick={() => onCurrencyChange(c)}
                className={`px-2 py-1 rounded transition-colors ${
                  currency === c
                    ? 'bg-[#111111] text-white shadow-xs'
                    : 'text-[#717171] hover:text-[#111111]'
                }`}
              >
                {c === 'USD' ? '$' : c === 'EUR' ? '€' : '£'}
              </button>
            ))}
          </div>

          {/* Always-visible A-list shortcut on mobile */}
          <button
            onClick={() => onNavigate('vip-pricing')}
            className="md:hidden flex items-center gap-1.5 py-2 px-2.5 text-[11px] font-semibold rounded-lg border border-[#315EFB]/25 bg-blue-50 text-[#315EFB] whitespace-nowrap"
            aria-label="View A-list VIP pricing"
          >
            <Star className="w-3.5 h-3.5" />
            <span>A-list VIP</span>
          </button>

          {/* Digital Ticket Wallet Button */}
          <button
            onClick={() => onNavigate('wallet')}
            className={`flex items-center gap-2 py-2 px-3 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              currentView === 'wallet'
                ? 'bg-[#315EFB]/10 text-[#315EFB] border-[#315EFB]/30'
                : 'bg-white text-[#111111] border-[#EAEAEA] hover:border-slate-300'
            }`}
            title="My Tickets"
          >
            <Ticket className="w-4 h-4 text-[#315EFB]" />
            <span className="hidden sm:inline">My Tickets</span>
            {ticketCount > 0 && (
              <span className="text-[11px] font-bold px-1.5 py-0.2 text-[#315EFB] tabular-nums">
                ({ticketCount})
              </span>
            )}
          </button>

          {/* Portal Switcher (Customer / Organizer / Scanner / Admin) */}
          <div className="relative">
            <button
              onClick={() => {
                setRoleDropdownOpen(!roleDropdownOpen);
                setLocationDropdownOpen(false);
              }}
              className="flex items-center gap-1.5 py-2 px-3.5 text-xs font-medium bg-[#111111] text-white rounded-lg hover:bg-black transition-colors whitespace-nowrap shadow-xs"
            >
              {userRole === 'admin' ? (
                <>
                  <Shield className="w-3.5 h-3.5 text-amber-400" />
                  <span>Admin Portal</span>
                </>
              ) : userRole === 'organizer' ? (
                <>
                  <Briefcase className="w-3.5 h-3.5 text-blue-400" />
                  <span>Organizer</span>
                </>
              ) : userRole === 'staff' ? (
                <>
                  <QrCode className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Scanner</span>
                </>
              ) : (
                <>
                  <User className="w-3.5 h-3.5" />
                  <span>Account</span>
                </>
              )}
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {roleDropdownOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-white border border-[#EAEAEA] rounded-xl shadow-xl py-2 z-50">
                <div className="px-3.5 py-1.5 border-b border-slate-100">
                  <p className="text-[11px] text-[#717171] uppercase tracking-wider font-semibold">Active Mode</p>
                  <p className="text-xs font-semibold text-[#111111] capitalize">{userRole} View</p>
                </div>
                <div className="py-1">
                  <button
                    onClick={() => {
                      onRoleChange('customer');
                      onNavigate('wallet');
                      setRoleDropdownOpen(false);
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-[#111111] hover:bg-slate-50 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <User className="w-3.5 h-3.5 text-[#717171]" />
                      Customer (My Tickets)
                    </span>
                    {userRole === 'customer' && <span className="text-[#315EFB] font-bold">✓</span>}
                  </button>

                  <button
                    onClick={() => {
                      onRoleChange('organizer');
                      onNavigate('organizer');
                      setRoleDropdownOpen(false);
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-[#111111] hover:bg-slate-50 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Briefcase className="w-3.5 h-3.5 text-blue-600" />
                      Organizer Dashboard
                    </span>
                    {userRole === 'organizer' && <span className="text-[#315EFB] font-bold">✓</span>}
                  </button>

                  <button
                    onClick={() => {
                      onRoleChange('staff');
                      onNavigate('scanner');
                      setRoleDropdownOpen(false);
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-[#111111] hover:bg-slate-50 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                      Staff Ticket Scanner
                    </span>
                    {userRole === 'staff' && <span className="text-[#315EFB] font-bold">✓</span>}
                  </button>

                  <button
                    onClick={() => {
                      onRoleChange('admin');
                      onNavigate('admin');
                      setRoleDropdownOpen(false);
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-[#111111] hover:bg-slate-50 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Shield className="w-3.5 h-3.5 text-amber-600" />
                      Platform Administration
                    </span>
                    {userRole === 'admin' && <span className="text-[#315EFB] font-bold">✓</span>}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mobile menu toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 text-[#717171] hover:text-[#111111]"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#EAEAEA] bg-white px-4 pt-3 pb-6 space-y-4">
          <div className="grid grid-cols-2 gap-2 text-sm font-medium">
            <button
              onClick={() => {
                onNavigate('discover', 'concerts');
                setMobileMenuOpen(false);
              }}
              className="py-2 px-3 text-left rounded-lg bg-slate-50 text-[#111111]"
            >
              Concerts
            </button>
            <button
              onClick={() => {
                onNavigate('discover', 'cinema');
                setMobileMenuOpen(false);
              }}
              className="py-2 px-3 text-left rounded-lg bg-slate-50 text-[#111111]"
            >
              Cinema
            </button>
            <button
              onClick={() => {
                onNavigate('discover', 'celebrity-experiences');
                setMobileMenuOpen(false);
              }}
              className="py-2 px-3 text-left rounded-lg bg-slate-50 text-[#111111]"
            >
              Experiences
            </button>
            <button
              onClick={() => {
                onNavigate('discover', 'festivals');
                setMobileMenuOpen(false);
              }}
              className="py-2 px-3 text-left rounded-lg bg-slate-50 text-[#111111]"
            >
              Festivals
            </button>
            <button
              onClick={() => {
                onNavigate('vip-pricing');
                setMobileMenuOpen(false);
              }}
              className="py-2 px-3 text-left rounded-lg bg-blue-50 text-[#315EFB] font-semibold"
            >
              A-list VIP prices
            </button>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
            <span className="text-[#717171]">Preferred Currency:</span>
            <div className="flex items-center gap-1">
              {(['USD', 'EUR', 'GBP'] as CurrencyCode[]).map(c => (
                <button
                  key={c}
                  onClick={() => onCurrencyChange(c)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold ${
                    currency === c ? 'bg-[#111111] text-white' : 'text-[#717171]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
