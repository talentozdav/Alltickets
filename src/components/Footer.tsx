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
        
        {/* Top Section */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-8">
          
          {/* Brand Col */}
          <div className="md:col-span-2 space-y-3">
            <span className="text-xl font-bold tracking-tight text-[#111111]">
              AllTickets<span className="text-[#315EFB]">.store</span>
            </span>
            <p className="text-sm font-medium text-[#111111]">
              "Every experience. One destination."
            </p>
            <p className="max-w-sm text-xs leading-relaxed text-[#717171]">
              The international event discovery and ticketing marketplace serving entertainment seekers across the United States and Europe. Built with cryptographic ticket security and verified organizer settlement.
            </p>
            <div className="flex items-center gap-2 pt-2 text-[#111111]">
              <Globe className="w-4 h-4 text-[#717171]" />
              <span className="font-medium">Operating in USD ($), EUR (€), GBP (£)</span>
            </div>
          </div>

          {/* Categories */}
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
                <button onClick={() => onNavigateCategory('celebrity-experiences')} className="hover:text-[#111111] transition-colors">
                  VIP Approval Certificate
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

          {/* Organizers */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#111111]">
              For Organizers
            </h4>
            <ul className="space-y-2">
              <li>
                <button onClick={onBecomeOrganizer} className="text-[#315EFB] font-semibold hover:underline">
                  Become an Organizer
                </button>
              </li>
              <li>
                <button onClick={() => onOpenPolicy('organizer')} className="hover:text-[#111111] transition-colors">
                  Organizer Agreement
                </button>
              </li>
              <li>
                <span className="text-[#717171]">Stripe Connect Settlement</span>
              </li>
              <li>
                <span className="text-[#717171]">Gate Scanning App</span>
              </li>
              <li>
                <span className="text-[#717171]">Commission Structure</span>
              </li>
            </ul>
          </div>

          {/* Legal & Trust */}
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

        {/* Bottom Bar */}
        <div className="pt-8 border-t border-[#EAEAEA] flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-[#717171]">
          <p>© 2026 AllTickets Inc. All rights reserved. https://alltickets.store</p>
          <div className="flex items-center gap-4">
            <span>PCI-DSS Level 1 Compliant</span>
            <span aria-hidden="true">·</span>
            <span>256-Bit TLS Encryption</span>
            <span aria-hidden="true">·</span>
            <span>Cryptographic Barcode Tokens</span>
          </div>
        </div>

      </div>
    </footer>
  );
};
