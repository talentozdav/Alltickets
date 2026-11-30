import React, { useState } from 'react';
import { Armchair, CheckCircle2 } from 'lucide-react';
import { SeatMap, Seat, CurrencyCode } from '../types';
import { formatPrice } from '../lib/formatters';

interface CinemaSeatPickerProps {
  seatMap: SeatMap;
  currency: CurrencyCode;
  selectedSeats: Seat[];
  onToggleSeat: (seat: Seat) => void;
  maxSeats?: number;
}

export const CinemaSeatPicker: React.FC<CinemaSeatPickerProps> = ({
  seatMap,
  currency,
  selectedSeats,
  onToggleSeat,
  maxSeats = 6,
}) => {
  const [selectedShowtime, setSelectedShowtime] = useState('19:30');
  const showtimes = ['14:15', '17:00', '19:30', '22:15'];

  const isSeatSelected = (seatId: string) => selectedSeats.some(s => s.id === seatId);

  return (
    <div className="bg-slate-50 border border-[#EAEAEA] rounded-xl p-6 space-y-6">
      {/* Showtime Selector */}
      <div className="space-y-2">
        <label className="text-xs font-semibold uppercase tracking-wider text-[#717171] block">
          Select Screening Showtime
        </label>
        <div className="flex items-center gap-2 flex-wrap">
          {showtimes.map(time => (
            <button
              key={time}
              onClick={() => setSelectedShowtime(time)}
              className={`py-1.5 px-3.5 text-xs font-semibold rounded-lg border transition-colors ${
                selectedShowtime === time
                  ? 'bg-[#111111] text-white border-[#111111]'
                  : 'bg-white text-[#111111] border-[#EAEAEA] hover:border-slate-300'
              }`}
            >
              {time} Dolby Laser
            </button>
          ))}
        </div>
      </div>

      {/* Screen Curved Arc */}
      <div className="space-y-2 pt-2">
        <div className="relative mx-auto w-4/5 h-2.5 bg-slate-300 rounded-t-full shadow-inner" />
        <p className="text-[11px] text-center uppercase tracking-widest text-[#717171] font-medium">
          Screen (Dolby Atmos & 70mm Laser)
        </p>
      </div>

      {/* Auditorium Seating Grid */}
      <div className="overflow-x-auto py-4">
        <div className="min-w-[320px] max-w-[460px] mx-auto space-y-2.5">
          {seatMap.rows.map(rowLabel => {
            const rowSeats = seatMap.seats.filter(s => s.rowLabel === rowLabel);
            return (
              <div key={rowLabel} className="flex items-center justify-center gap-2">
                <span className="w-5 text-xs font-semibold text-[#717171] text-right font-mono">
                  {rowLabel}
                </span>

                <div className="flex items-center gap-1.5">
                  {rowSeats.map(seat => {
                    const selected = isSeatSelected(seat.id);
                    const isSold = seat.status === 'sold';
                    const isVip = seat.tier === 'vip_recliner';
                    const isPremium = seat.tier === 'premium';

                    return (
                      <button
                        key={seat.id}
                        disabled={isSold}
                        onClick={() => onToggleSeat(seat)}
                        title={`Row ${seat.rowLabel}, Seat ${seat.seatNumber} — ${seat.tier.replace('_', ' ')} (${formatPrice(seat.priceCents, currency)})`}
                        className={`w-7 h-7 sm:w-8 sm:h-8 rounded text-[11px] font-medium flex items-center justify-center transition-all ${
                          isSold
                            ? 'bg-slate-200 text-slate-400 cursor-not-allowed border border-transparent'
                            : selected
                            ? 'bg-[#315EFB] text-white shadow-xs font-bold ring-2 ring-[#315EFB]/30'
                            : isVip
                            ? 'bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100'
                            : isPremium
                            ? 'bg-indigo-50 border border-indigo-200 text-indigo-900 hover:bg-indigo-100'
                            : 'bg-white border border-[#EAEAEA] text-[#111111] hover:border-slate-400'
                        }`}
                      >
                        {seat.seatNumber}
                      </button>
                    );
                  })}
                </div>

                <span className="w-5 text-xs font-semibold text-[#717171] font-mono">
                  {rowLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Seating Tier Legend */}
      <div className="flex items-center justify-center flex-wrap gap-4 pt-3 border-t border-[#EAEAEA] text-xs text-[#717171]">
        <div className="flex items-center gap-1.5">
          <div className="w-3.5 h-3.5 rounded bg-white border border-[#EAEAEA]" />
          <span>Standard</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3.5 h-3.5 rounded bg-indigo-50 border border-indigo-200" />
          <span>Premium Club</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3.5 h-3.5 rounded bg-amber-50 border border-amber-300" />
          <span>VIP Recliner</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3.5 h-3.5 rounded bg-[#315EFB]" />
          <span className="font-semibold text-[#111111]">Selected</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3.5 h-3.5 rounded bg-slate-200 text-slate-400" />
          <span>Unavailable</span>
        </div>
      </div>

      {/* Selected Seats Summary */}
      {selectedSeats.length > 0 && (
        <div className="bg-white border border-[#EAEAEA] rounded-lg p-3.5 flex items-center justify-between text-xs">
          <div>
            <span className="font-semibold text-[#111111]">Selected Seats: </span>
            <span className="text-[#717171]">
              {selectedSeats.map(s => `${s.rowLabel}${s.seatNumber}`).join(', ')}
            </span>
          </div>
          <span className="font-mono font-semibold text-[#111111] tabular-nums">
            {formatPrice(selectedSeats.reduce((acc, s) => acc + s.priceCents, 0), currency)}
          </span>
        </div>
      )}
    </div>
  );
};
