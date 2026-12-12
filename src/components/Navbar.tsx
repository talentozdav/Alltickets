import React, { useState } from 'react';
import {
  Ticket,
  MapPin,
  User,
  Shield,
  Briefcase,
  QrCode,
  Menu,
  X,
  ChevronDown,
  Star,
  LogOut,
  LogIn,
} from 'lucide-react';
import { CurrencyCode, Profile, UserRole } from '../types';

interface NavbarProps {
  currentView: string;
  onNavigate: (view: string, filterCategory?: string) => void;
  currency: CurrencyCode;
  onCurrencyChange: (c: CurrencyCode) => void;
  selectedCity: string;
  onCityChange: (city: string) => void;
  userRole: UserRole;
  currentUser: Profile | null;
  onRoleChange: (role: UserRole) => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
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
  currentUser,
  onRoleChange,
  onOpenAuth,
  onSignOut,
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

  const isDev = import.meta.env.DEV;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#EAEAEA]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">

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

        {/* ZONE 2: Concise Navigation Links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#717171]">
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
            onClick={() => onNavigate('discover', 'sports')}
            className="hover:text-[#111111] transition-colors whitespace-nowrap shrink-0"
          >
            Sports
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
            VIP Certificates
          </button>
        </nav>

        {/* ZONE 3: Tools, Wallet & Account */}
        <div className="flex items-center gap-2.5 shrink-0">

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

          {/* Mobile VIP shortcut */}
          <button
            onClick={() => onNavigate('vip-pricing')}
            className="md:hidden flex items-center gap-1 py-2 px-2.5 text-[11px] font-semibold rounded-lg border border-[#315EFB]/25 bg-blue-50 text-[#315EFB] whitespace-nowrap"
            aria-label="View VIP Approval Certificates"
          >
            <Star className="w-3.5 h-3.5" />
            <span>VIP</span>
          </button>

          {/* Digital Ticket Wallet Button */}
          <button
            onClick={() => onNavigate('wallet')}
            className={`flex items-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              currentView === 'wallet'
                ? 'bg-[#315EFB]/10 text-[#315EFB] border-[#315EFB]/30'
                : 'bg-white text-[#111111] border-[#EAEAEA] hover:border-slate-300'
            }`}
            title="My Tickets & Order Lookup"
          >
            <Ticket className="w-4 h-4 text-[#315EFB]" />
            <span className="hidden sm:inline">My Tickets</span>
            {ticketCount > 0 && (
              <span className="text-[11px] font-bold text-[#315EFB] tabular-nums">
                ({ticketCount})
              </span>
            )}
          </button>

          {/* Sign In Button when guest */}
          {!currentUser && (
            <button
              onClick={onOpenAuth}
              className="hidden sm:flex items-center gap-1.5 py-2 px-3 text-xs font-semibold border border-[#EAEAEA] text-[#111111] rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5 text-[#315EFB]" />
              <span>Sign In</span>
            </button>
          )}

          {/* Account / Portal Menu */}
          <div className="relative">
            <button
              onClick={() => {
                setRoleDropdownOpen(!roleDropdownOpen);
                setLocationDropdownOpen(false);
              }}
              className="flex items-center gap-1.5 py-2 px-3 text-xs font-medium bg-[#111111] text-white rounded-lg hover:bg-black transition-colors whitespace-nowrap shadow-xs"
            >
              {userRole === 'admin' ? (
                <>
                  <Shield className="w-3.5 h-3.5 text-amber-400" />
                  <span>Admin</span>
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
                  <span className="max-w-[90px] truncate">{currentUser ? currentUser.fullName.split(' ')[0] : 'Portals'}</span>
                </>
              )}
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {roleDropdownOpen && (
              <div className="absolute right-0 mt-2 w-60 bg-white border border-[#EAEAEA] rounded-xl shadow-xl py-2 z-50">
                <div className="px-3.5 py-2 border-b border-slate-100">
                  <p className="text-[10px] text-[#717171] uppercase tracking-wider font-semibold">
                    {currentUser ? 'Signed In As' : 'Workspace Access'}
                  </p>
                  <p className="text-xs font-semibold text-[#111111] truncate">
                    {currentUser ? `${currentUser.email} (${currentUser.role})` : 'Guest Browser Session'}
                  </p>
                </div>

                <div className="py-1">
                  <button
                    onClick={() => {
                      setRoleDropdownOpen(false);
                      onOpenAuth();
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-[#315EFB] font-semibold hover:bg-slate-50 flex items-center gap-2"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{currentUser ? 'Switch / Register Account' : 'Sign In / Create Account'}</span>
                  </button>

                  <button
                    onClick={() => {
                      setRoleDropdownOpen(false);
                      if (currentUser?.role === 'customer' || isDev) {
                        if (isDev && !currentUser) onRoleChange('customer');
                        onNavigate('wallet');
                      } else {
                        onOpenAuth();
                      }
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-[#111111] hover:bg-slate-50 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <User className="w-3.5 h-3.5 text-[#717171]" />
                      Customer Wallet & Lookup
                    </span>
                    {userRole === 'customer' && <span className="text-[#315EFB] font-bold">✓</span>}
                  </button>

                  <button
                    onClick={() => {
                      setRoleDropdownOpen(false);
                      if (currentUser?.role === 'organizer' || currentUser?.role === 'admin') {
                        onNavigate('organizer');
                      } else if (isDev) {
                        onRoleChange('organizer');
                      } else {
                        onOpenAuth();
                      }
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-[#111111] hover:bg-slate-50 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Briefcase className="w-3.5 h-3.5 text-blue-600" />
                      Organizer Dashboard
                    </span>
                    {userRole === 'organizer' && <span className="text-[#315EFB] font-bold">✓</span>}
                  </button>

                  {(isDev || userRole === 'staff' || userRole === 'admin') && (
                    <button
                      onClick={() => {
                        setRoleDropdownOpen(false);
                        if (currentUser?.role === 'staff' || currentUser?.role === 'admin') {
                          onNavigate('scanner');
                        } else {
                          onRoleChange('staff');
                        }
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs text-[#111111] hover:bg-slate-50 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                        Staff Ticket Scanner
                      </span>
                      {userRole === 'staff' && <span className="text-[#315EFB] font-bold">✓</span>}
                    </button>
                  )}

                  <button
                    onClick={() => {
                      setRoleDropdownOpen(false);
                      onRoleChange('admin');
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-[#111111] hover:bg-slate-50 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Shield className="w-3.5 h-3.5 text-amber-600" />
                      Platform Administration
                    </span>
                    {userRole === 'admin' && <span className="text-[#315EFB] font-bold">✓</span>}
                  </button>

                  {currentUser && (
                    <button
                      onClick={() => {
                        setRoleDropdownOpen(false);
                        onSignOut();
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs text-red-600 hover:bg-red-50 flex items-center gap-2 border-t border-slate-100 mt-1"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  )}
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
            <button onClick={() => { onNavigate('discover', 'concerts'); setMobileMenuOpen(false); }} className="py-2 px-3 text-left rounded-lg bg-slate-50 text-[#111111]">
              Concerts
            </button>
            <button onClick={() => { onNavigate('discover', 'cinema'); setMobileMenuOpen(false); }} className="py-2 px-3 text-left rounded-lg bg-slate-50 text-[#111111]">
              Cinema
            </button>
            <button onClick={() => { onNavigate('discover', 'sports'); setMobileMenuOpen(false); }} className="py-2 px-3 text-left rounded-lg bg-slate-50 text-[#111111]">
              Sports
            </button>
            <button onClick={() => { onNavigate('discover', 'festivals'); setMobileMenuOpen(false); }} className="py-2 px-3 text-left rounded-lg bg-slate-50 text-[#111111]">
              Festivals
            </button>
            <button onClick={() => { onNavigate('vip-pricing'); setMobileMenuOpen(false); }} className="py-2 px-3 text-left rounded-lg bg-blue-50 text-[#315EFB] font-semibold">
              VIP Certificates
            </button>
            <button onClick={() => { setMobileMenuOpen(false); onOpenAuth(); }} className="py-2 px-3 text-left rounded-lg bg-slate-100 text-[#111111] font-semibold">
              {currentUser ? 'Account Settings' : 'Sign In / Register'}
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
