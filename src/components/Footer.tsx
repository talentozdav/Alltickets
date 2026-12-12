import React from 'react';
import { Globe, ShieldCheck } from 'lucide-react';

interface FooterProps {
  onOpenPolicy: (type: 'terms' | 'privacy' | 'refund' | 'transfer' | 'organizer') => void;
  onNavigateCategory: (cat: string) => void;
  onBecomeOrganizer: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  onOpenPolicy,
  onNavigateCategory,
  onBecomeOrganizer,
}) => {
  return (
    <footer className="bg-white border-t border-[#EAEAEA] mt-24 text-xs text-[#717171]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-12">

        <div className="grid grid-cols-1 md:grid-cols-5 gap-8">
          <div className="md:col-span-2 space-y-3">
            <span className="text-xl font-bold tracking-tight text-[#111111]">
              AllTickets<span className="text-[#315EFB]">.store</span>
            </span>
            <p className="text-sm font-medium text-[#111111]">
              "Every experience. One destination."
            </p>
            <p className="max-w-sm text-xs leading-relaxed text-[#717171]">
              The international event discovery and ticketing marketplace serving entertainment seekers across the United States, United Kingdom, and Europe with HMAC-signed digital passes and verified settlement.
            </p>
            <div className="flex items-center gap-2 pt-2 text-[#111111]">
              <Globe className="w-4 h-4 text-[#717171]" />
              <span className="font-medium">Operating in USD ($), EUR (€), GBP (£)</span>
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#111111]">
              Browse Categories
            </h4>
            <ul className="space-y-2">
              <li>
                <button onClick={() => onNavigateCategory('concerts')} className="hover:text-[#111111] transition-colors">
                  Concerts & Live Music
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateCategory('cinema')} className="hover:text-[#111111] transition-colors">
                  Cinema & Screenings
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateCategory('sports')} className="hover:text-[#111111] transition-colors">
                  Sports & Live Arena
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateCategory('celebrity-experiences')} className="hover:text-[#111111] transition-colors">
                  VIP Approval Certificates
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateCategory('festivals')} className="hover:text-[#111111] transition-colors">
                  Music Festivals
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateCategory('theatre')} className="hover:text-[#111111] transition-colors">
                  Theatre & Performing Arts
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#111111]">
              For Organizers
            </h4>
            <ul className="space-y-2">
              <li>
                <button onClick={onBecomeOrganizer} className="text-[#315EFB] font-semibold hover:underline">
                  Organizer Portal & Onboarding
                </button>
              </li>
              <li>
                <button onClick={() => onOpenPolicy('organizer')} className="hover:text-[#111111] transition-colors">
                  Organizer Agreement
                </button>
              </li>
              <li>
                <span className="text-[#717171]">Gate Scanning Console</span>
              </li>
              <li>
                <span className="text-[#717171]">Commission Structure</span>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#111111]">
              Trust & Legal
            </h4>
            <ul className="space-y-2">
              <li>
                <button onClick={() => onOpenPolicy('terms')} className="hover:text-[#111111] transition-colors">
                  Terms and Conditions
                </button>
              </li>
              <li>
                <button onClick={() => onOpenPolicy('privacy')} className="hover:text-[#111111] transition-colors">
                  Privacy Policy (GDPR / CCPA)
                </button>
              </li>
              <li>
                <button onClick={() => onOpenPolicy('refund')} className="hover:text-[#111111] transition-colors">
                  Refund & Cancellation Policy
                </button>
              </li>
              <li>
                <button onClick={() => onOpenPolicy('transfer')} className="hover:text-[#111111] transition-colors">
                  Digital Ticket Transfer Rules
                </button>
              </li>
            </ul>
          </div>
        </div>

        <section aria-labelledby="payment-options-heading" className="pt-8 border-t border-[#EAEAEA] space-y-4">
          <div className="space-y-1">
            <h4 id="payment-options-heading" className="text-xs font-bold uppercase tracking-wider text-[#111111]">
              Payment Options
            </h4>
            <p className="max-w-3xl text-xs leading-relaxed text-[#717171]">
              Bitcoin (BTC) on-chain settlement and verified manual transfer options are supported during checkout. Apple Pay remains unavailable until Stripe Apple Pay merchant credentials are configured.
            </p>
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Payment methods">
            {['Bitcoin (BTC)', 'PayPal', 'Cash App', 'Zelle', 'Venmo', 'Chime'].map((method) => (
              <span key={method} className="rounded-lg border border-[#EAEAEA] bg-slate-50 px-3 py-2 text-xs font-semibold text-[#111111]">
                {method}
              </span>
            ))}
            <span className="rounded-lg border border-[#EAEAEA] bg-slate-100 px-3 py-2 text-xs font-medium text-[#717171]">
              Apple Pay (Unavailable)
            </span>
          </div>
          <div className="flex items-start gap-2 rounded-xl bg-slate-50 border border-[#EAEAEA] p-4 text-xs leading-relaxed text-[#525252]">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#315EFB]" />
            <p>
              Payment is confirmed only after funds are received and verified. Target delivery is within one hour after payment verification and confirmed ticket or VIP Approval Certificate availability. No delivery time is guaranteed before verification and approval.
            </p>
          </div>
        </section>

        <div className="pt-8 border-t border-[#EAEAEA] flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-[#717171]">
          <p>© 2026 AllTickets Inc. All rights reserved. https://alltickets.store</p>
          <div className="flex items-center gap-4">
            <span>256-Bit TLS Encryption</span>
            <span aria-hidden="true">·</span>
            <span>HMAC-Signed Barcode Passes</span>
            <span aria-hidden="true">·</span>
            <span>US · UK · EU Markets</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
