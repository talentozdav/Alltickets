import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { EventItem, CurrencyCode } from '../types';
import { formatConvertedPrice, formatPrice, formatDate } from '../lib/formatters';

interface EventCardProps {
  event: EventItem;
  currentCurrency: CurrencyCode;
  onSelect: (event: EventItem) => void;
}

export const EventCard: React.FC<EventCardProps> = ({ event, currentCurrency, onSelect }) => {
  const showSettlementNote = currentCurrency !== event.currency;

  return (
    <div
      onClick={() => onSelect(event)}
      className="group cursor-pointer bg-white border border-[#EAEAEA] rounded-xl overflow-hidden hover:border-slate-300 transition-all duration-200 flex flex-col h-full"
    >
      {/* Media Container */}
      <div className="relative aspect-[16/10] w-full bg-slate-100 overflow-hidden">
        <div data-image-fallback="true" className="absolute inset-0 hidden items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-[#315EFB] px-5 text-center text-sm font-bold text-white">{event.categoryName}<span className="mt-1 block text-xs font-normal text-white/75">AllTickets experience</span></div>
        <img
          src={event.imageUrl}
          alt={event.title}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={(event) => { event.currentTarget.style.display = 'none'; const fallback = event.currentTarget.parentElement?.querySelector('[data-image-fallback]') as HTMLElement | null; if (fallback) fallback.style.display = 'flex'; }}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200" />
      </div>

      {/* Content Container */}
      <div className="p-5 flex flex-col flex-1 justify-between">
        <div className="space-y-2">
          <div className="flex items-center flex-wrap gap-1.5 text-xs text-[#717171]">
            <span>{event.categoryName}</span>
            <span aria-hidden="true">·</span>
            <span>{event.venue?.city || 'Location to be confirmed'}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDate(event.startTime)}</span>
          </div>

          <h3 className="text-base font-semibold text-[#111111] leading-snug group-hover:text-[#315EFB] transition-colors line-clamp-2">
            {event.title}
          </h3>

          {event.performer && (
            <p className="text-xs text-[#717171] line-clamp-1">
              {event.performer}
            </p>
          )}
        </div>

        {/* Pricing and Action Baseline */}
        <div className="pt-4 mt-3 border-t border-[#EAEAEA] flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-[#717171] block">
              Tickets From
            </span>
            <span className="text-sm font-semibold text-[#111111] font-mono tabular-nums">
              {formatConvertedPrice(event.startingPriceCents, event.currency, currentCurrency)}
            </span>
            {showSettlementNote && (
              <span className="block text-[10px] text-[#717171] font-mono">
                Billed {formatPrice(event.startingPriceCents, event.currency)}
              </span>
            )}
          </div>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onSelect(event);
            }}
            className="flex items-center gap-1 text-xs font-semibold text-[#315EFB] group-hover:translate-x-0.5 transition-transform shrink-0"
          >
            <span>Book Tickets</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
