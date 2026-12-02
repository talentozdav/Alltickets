import React from 'react';
import { X, ShieldCheck } from 'lucide-react';

interface PoliciesModalProps {
  policyType: 'terms' | 'privacy' | 'refund' | 'transfer' | 'organizer';
  onClose: () => void;
}

export const PoliciesModal: React.FC<PoliciesModalProps> = ({ policyType, onClose }) => {
  const getPolicyContent = () => {
    switch (policyType) {
      case 'terms':
        return {
          title: 'Terms and Conditions',
          content: `1. Acceptance of Terms: By accessing AllTickets (https://alltickets.store), you agree to be bound by these marketplace terms.
2. Digital Ticket Authenticity: AllTickets issues digitally signed, cryptographically verified ticket passes. Duplicate copies, altered screenshots, or resale above face value violate platform guidelines.
3. Inventory & Concurrency: All ticket reservations are held for exactly 10 minutes during the checkout window. If payment is not finalized, inventory is returned atomically to the pool.
4. Venue Admission: Admission is conditioned upon presentation of a valid barcode pass and government-issued ID matching the purchaser or authorized transferee.`,
        };
      case 'privacy':
        return {
          title: 'Privacy Policy (GDPR & CCPA Compliant)',
          content: `1. Data Collection: We collect only operational data necessary for ticket issuance, fraud mitigation, and gate check-in verification (Name, Email, Billing Address).
2. Payment Security: Payment details are transmitted directly to Stripe via PCI-DSS Level 1 compliant tokenization. Card numbers and CVVs are never stored on AllTickets servers.
3. Your Rights: Under GDPR (EU/UK) and CCPA (California), you have the right to request data export, modification, or complete account deletion.
4. Contact: Privacy queries can be directed to privacy@alltickets.store.`,
        };
      case 'refund':
        return {
          title: 'Refund & Cancellation Policy',
          content: `1. Event Reschedule or Cancellation: In the event of an organizer-mandated cancellation, ticket holders receive a 100% full refund of the ticket face value and service fee directly to their original payment method.
2. Self-Service Wallet Refunds: Valid unused tickets can be requested for refund through the customer wallet up to 48 hours prior to door opening, subject to event policy.
3. Post-Entry: Once a ticket has been scanned and marked as Checked-In at the venue gate, it is irrevocably redeemed and ineligible for refund.`,
        };
      case 'transfer':
        return {
          title: 'Digital Ticket Transfer Policy',
          content: `1. Cryptographic Re-Keying: When transferring a ticket to a friend or family member, the original barcode is instantly revoked on the server and a newly signed HMAC token is generated for the recipient.
2. Prevention of Scalping: Tickets may only be transferred at authorized face value to protect attendees from unverified black-market scalping.
3. VIP Packages: Certain high-security VIP VIP Approval Certificate passes may require verified photo identification at the concierge desk and require 48-hour prior authorization for transfer.`,
        };
      case 'organizer':
        return {
          title: 'Organizer Agreement & Marketplace Settlement',
          content: `1. Verification & KYC: Event organizers must undergo business identity verification and connect a valid Stripe Connect account before ticket revenue can be settled.
2. Platform Commission: AllTickets assesses a transparent 5% platform commission + $1.50 per ticket issued.
3. Payout Schedule: Funds are settled via automated rolling deposits 48 hours following verified event completion, protecting customers and organizers alike.`,
        };
    }
  };

  const { title, content } = getPolicyContent();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-lg w-full border border-[#EAEAEA] shadow-2xl overflow-hidden p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#EAEAEA]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#315EFB]" />
            <h3 className="text-base font-bold text-[#111111]">{title}</h3>
          </div>
          <button onClick={onClose} className="text-[#717171] hover:text-[#111111]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="text-xs text-[#717171] leading-relaxed whitespace-pre-line max-h-96 overflow-y-auto pr-2">
          {content}
        </div>

        <div className="pt-2 flex justify-end">
          <button
            onClick={onClose}
            className="py-2 px-5 bg-[#111111] hover:bg-black text-white text-xs font-semibold rounded-xl transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
