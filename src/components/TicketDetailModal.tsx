import React, { useState } from 'react';
import {
  X,
  Calendar,
  MapPin,
  Clock,
  ShieldCheck,
  Send,
  RotateCcw,
  Printer,
  Copy,
  Check,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { DigitalTicket } from '../types';
import { formatDate, formatTime, formatPrice } from '../lib/formatters';

interface TicketDetailModalProps {
  ticket: DigitalTicket;
  onClose: () => void;
  onTransfer: (ticket: DigitalTicket) => void;
  onRefund: (ticket: DigitalTicket) => void;
}

export const TicketDetailModal: React.FC<TicketDetailModalProps> = ({
  ticket,
  onClose,
  onTransfer,
  onRefund,
}) => {
  const [copiedToken, setCopiedToken] = useState(false);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(ticket.ticketNumber);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
  };

  const isCheckedIn = ticket.status === 'checked_in';
  const isRefunded = ticket.status === 'refunded';
  const isValid = ticket.status === 'valid';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-md w-full border border-[#EAEAEA] shadow-2xl overflow-hidden my-6">
        
        {/* Pass Header */}
        <div className="bg-[#111111] text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-widest text-[#717171] font-semibold">
              AllTickets Digital Pass
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-xs font-mono text-slate-300">#{ticket.orderNumber}</span>
          </div>

          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-md"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Pass Body */}
        <div className="p-6 space-y-6">
          
          {/* Status Indicator */}
          <div className="flex items-center justify-between pb-4 border-b border-[#EAEAEA]">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[#717171] block">
                Admission Status
              </span>
              <div className="flex items-center gap-1.5 mt-0.5">
                {isValid && (
                  <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Valid for Entry
                  </span>
                )}
                {isCheckedIn && (
                  <span className="text-xs font-bold text-blue-600 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    Checked In ({ticket.checkedInAt ? formatTime(ticket.checkedInAt) : 'Scanned'})
                  </span>
                )}
                {isRefunded && (
                  <span className="text-xs font-bold text-red-600 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Cancelled / Refunded
                  </span>
                )}
              </div>
            </div>

            <div className="text-right">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] block">
                Ticket Number
              </span>
              <button
                onClick={handleCopyCode}
                className="flex items-center gap-1 text-xs font-mono font-bold text-[#111111] hover:text-[#315EFB] transition-colors"
                title="Copy Ticket Code"
              >
                <span>{ticket.ticketNumber}</span>
                {copiedToken ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-[#717171]" />}
              </button>
            </div>
          </div>

          {/* Event Title & Metadata */}
          <div className="space-y-3">
            <h3 className="text-lg font-bold text-[#111111] leading-tight">
              {ticket.eventTitle}
            </h3>

            <div className="space-y-1.5 text-xs text-[#717171]">
              <div className="flex items-center gap-2">
                <Calendar className="w-3.5 h-3.5 text-[#315EFB]" />
                <span className="font-medium text-[#111111]">{formatDate(ticket.eventDate)}</span>
                <span>at {formatTime(ticket.eventDate)}</span>
              </div>

              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#315EFB]" />
                <span className="text-[#111111] font-medium">{ticket.venueName}</span>
                <span>({ticket.city}, {ticket.country})</span>
              </div>
            </div>
          </div>

          {/* Ticket Tier & Seat Information */}
          <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 border border-slate-100 rounded-xl text-xs">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[#717171] block">Tier</span>
              <span className="font-semibold text-[#111111]">{ticket.ticketTypeName}</span>
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[#717171] block">Seating / Access</span>
              <span className="font-semibold text-[#111111]">{ticket.seatInfo || 'General Admission'}</span>
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[#717171] block">Ticket Holder</span>
              <span className="font-semibold text-[#111111]">{ticket.holderName}</span>
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[#717171] block">Paid Amount</span>
              <span className="font-mono font-semibold text-[#111111] tabular-nums">
                {formatPrice(ticket.priceCents, ticket.currency)}
              </span>
            </div>
          </div>

          {/* QR Code Scannable Container */}
          <div className="flex flex-col items-center justify-center p-4 bg-white border border-[#EAEAEA] rounded-xl space-y-2">
            {ticket.qrDataUrl ? (
              <img
                src={ticket.qrDataUrl}
                alt="Ticket QR Code"
                className="w-48 h-48 object-contain"
              />
            ) : (
              <div className="w-48 h-48 bg-slate-100 flex items-center justify-center text-xs text-[#717171]">
                Generating QR...
              </div>
            )}
            <p className="text-[10px] uppercase tracking-widest text-[#717171] font-mono text-center">
              Scan at venue entrance · Non-transferable screenshot
            </p>
          </div>

          {/* Entry Instructions */}
          <div className="text-[11px] text-[#717171] bg-slate-50 p-3 rounded-lg border border-slate-100 space-y-1">
            <span className="font-semibold text-[#111111] block">Entry Instructions:</span>
            <p>{ticket.entryInstructions}</p>
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex items-center gap-2">
            {isValid && (
              <>
                <button
                  onClick={() => onTransfer(ticket)}
                  className="flex-1 py-2 px-3 text-xs font-semibold bg-white border border-[#EAEAEA] hover:border-slate-300 text-[#111111] rounded-lg transition-colors flex items-center justify-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5 text-[#315EFB]" />
                  <span>Transfer</span>
                </button>

                <button
                  onClick={() => onRefund(ticket)}
                  className="flex-1 py-2 px-3 text-xs font-semibold bg-white border border-[#EAEAEA] hover:border-red-300 text-red-600 rounded-lg transition-colors flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-red-500" />
                  <span>Refund</span>
                </button>
              </>
            )}

            <button
              onClick={() => window.print()}
              className="py-2 px-3 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-[#111111] rounded-lg transition-colors flex items-center justify-center gap-1.5"
              title="Print pass"
            >
              <Printer className="w-3.5 h-3.5 text-[#717171]" />
              <span className="hidden sm:inline">Print</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
