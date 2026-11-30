import React, { useState, useEffect } from 'react';
import {
  QrCode,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Search,
  Sparkles,
  Camera,
  UserCheck
} from 'lucide-react';
import { CheckInVerificationResult, DigitalTicket, EventItem } from '../types';
import { api } from '../lib/api';
import { formatTime } from '../lib/formatters';

interface StaffScannerViewProps {
  events: EventItem[];
}

export const StaffScannerView: React.FC<StaffScannerViewProps> = ({ events }) => {
  const [selectedEventId, setSelectedEventId] = useState<string>(events[0]?.id || '');
  const [inputToken, setInputToken] = useState('');
  const [verificationResult, setVerificationResult] = useState<CheckInVerificationResult | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [scannedHistory, setScannedHistory] = useState<CheckInVerificationResult[]>([]);
  const [recentTickets, setRecentTickets] = useState<DigitalTicket[]>([]);

  useEffect(() => {
    // Load existing tickets to offer 1-click test barcodes
    api.getTickets().then(tickets => {
      setRecentTickets(tickets);
    }).catch(console.error);
  }, []);

  const handleVerify = async (tokenToTest?: string) => {
    const token = (tokenToTest || inputToken).trim();
    if (!token) return;

    setIsVerifying(true);
    setVerificationResult(null);

    try {
      const result = await api.verifyTicket({
        qrToken: token,
        eventId: selectedEventId || undefined,
        staffId: 'staff-gate-lead-1',
        staffName: 'Sarah Jenkins (Gate Lead)',
      });

      setVerificationResult(result);
      setScannedHistory(prev => [result, ...prev.slice(0, 19)]);
      setInputToken('');
      
      // Refresh tickets to update statuses
      api.getTickets().then(setRecentTickets).catch(console.error);
    } catch (err: any) {
      setVerificationResult({
        valid: false,
        status: 'invalid_token',
        message: err.message || 'System error validating ticket token.',
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const currentEvent = events.find(e => e.id === selectedEventId) || events[0];

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      {/* Page Title & Operational Info */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#EAEAEA]">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-[#315EFB]/10 text-[#315EFB] rounded-lg">
              <QrCode className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#111111]">
              Gate Verification & Ticket Scanner
            </h1>
          </div>
          <p className="text-xs text-[#717171] mt-1">
            Server-authoritative HMAC token verification with atomic duplicate check-in prevention.
          </p>
        </div>

        {/* Event Gate Selector */}
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-[#717171]">Current Gate Event:</label>
          <select
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            className="text-xs font-medium py-2 px-3 border border-[#EAEAEA] rounded-lg bg-white text-[#111111] focus:outline-hidden focus:border-[#315EFB]"
          >
            {events.map(e => (
              <option key={e.id} value={e.id}>
                {e.title} ({e.venue.city})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Main Scanner Console */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-[#EAEAEA] rounded-2xl p-6 shadow-xs space-y-6">
            
            {/* Camera / Scan Viewfinder Simulation */}
            <div className="relative aspect-video bg-slate-900 rounded-xl overflow-hidden flex flex-col items-center justify-center text-white border border-slate-800">
              <div className="absolute inset-4 border-2 border-dashed border-[#315EFB]/60 rounded-lg pointer-events-none" />
              <Camera className="w-8 h-8 text-slate-400 mb-2 animate-pulse" />
              <p className="text-xs font-medium text-slate-300">
                Ready for Optical QR Scanner
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Align visitor barcode inside viewfinder or enter code below
              </p>
            </div>

            {/* Manual Token or Barcode Entry Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleVerify();
              }}
              className="space-y-3"
            >
              <label className="text-xs font-semibold uppercase tracking-wider text-[#717171] block">
                Cryptographic Token or Ticket Number
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-3 text-[#717171]" />
                  <input
                    type="text"
                    placeholder="Paste QR Token (e.g. ATT-tkt...) or Ticket # (e.g. TKT-78A1-01)"
                    value={inputToken}
                    onChange={(e) => setInputToken(e.target.value)}
                    className="w-full text-xs font-mono pl-9 pr-3 py-2.5 border border-[#EAEAEA] rounded-xl focus:outline-hidden focus:border-[#315EFB]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isVerifying || !inputToken.trim()}
                  className="py-2.5 px-5 bg-[#111111] hover:bg-black text-white text-xs font-semibold rounded-xl transition-colors disabled:opacity-50"
                >
                  {isVerifying ? 'Verifying...' : 'Validate Entry'}
                </button>
              </div>
            </form>

            {/* Live Verification Result Banner */}
            {verificationResult && (
              <div
                className={`p-5 rounded-xl border animate-in fade-in duration-200 ${
                  verificationResult.valid
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : verificationResult.status === 'already_checked_in'
                    ? 'bg-red-50 border-red-200 text-red-950'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="flex items-start gap-3">
                  {verificationResult.valid ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                  ) : verificationResult.status === 'already_checked_in' ? (
                    <XCircle className="w-6 h-6 text-red-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
                  )}

                  <div className="space-y-1">
                    <p className="text-sm font-bold">
                      {verificationResult.valid ? 'ENTRY GRANTED' : 'ENTRY REFUSED'}
                    </p>
                    <p className="text-xs leading-relaxed">
                      {verificationResult.message}
                    </p>
                    {verificationResult.ticket && (
                      <div className="pt-2 text-xs font-mono flex flex-wrap gap-x-4 gap-y-1">
                        <span>Holder: {verificationResult.ticket.holderName}</span>
                        <span>Tier: {verificationResult.ticket.ticketTypeName}</span>
                        <span>Seat: {verificationResult.ticket.seatInfo}</span>
                        <span>Order: #{verificationResult.ticket.orderNumber}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Quick Test Barcodes for Instant Evaluation */}
            <div className="space-y-2 pt-2 border-t border-[#EAEAEA]">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold block">
                Quick Test Shortcuts (1-Click Test Scans)
              </span>
              <div className="flex flex-wrap gap-2">
                {recentTickets.slice(0, 4).map(tkt => (
                  <button
                    key={tkt.id}
                    onClick={() => handleVerify(tkt.qrToken)}
                    className="py-1.5 px-3 rounded-lg border border-[#EAEAEA] bg-slate-50 hover:bg-slate-100 text-[11px] font-mono text-[#111111] transition-colors"
                  >
                    Scan {tkt.ticketNumber} ({tkt.status})
                  </button>
                ))}
                <button
                  onClick={() => handleVerify('ATT-FAKE-TOKEN-INVALID-ATTEMPT')}
                  className="py-1.5 px-3 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] font-mono text-red-700 transition-colors"
                >
                  Scan Invalid Fake Token
                </button>
              </div>
            </div>

          </div>
        </div>

        {/* Scan History and Event Gate Stats */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Active Gate Metrics */}
          <div className="bg-white border border-[#EAEAEA] rounded-2xl p-5 shadow-xs space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#717171]">
              Gate Statistics · {currentEvent.venue.name}
            </h3>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl">
                <span className="text-[#717171] block">Venue Capacity</span>
                <span className="text-lg font-bold font-mono tabular-nums text-[#111111]">
                  {currentEvent.venue.capacity.toLocaleString()}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl">
                <span className="text-[#717171] block">Scanned Passes</span>
                <span className="text-lg font-bold font-mono tabular-nums text-[#315EFB]">
                  {scannedHistory.filter(s => s.valid).length} verified
                </span>
              </div>
            </div>
          </div>

          {/* Real-time Scan Audit Log */}
          <div className="bg-white border border-[#EAEAEA] rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#717171]">
                Real-Time Gate Log
              </h3>
              <span className="text-[11px] text-[#717171] font-mono">
                {scannedHistory.length} actions
              </span>
            </div>

            {scannedHistory.length === 0 ? (
              <p className="text-xs text-[#717171] py-4 text-center">
                No tickets scanned yet this session.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto pr-1">
                {scannedHistory.map((scan, i) => (
                  <div key={i} className="py-2.5 text-xs flex items-start justify-between gap-2">
                    <div>
                      <p className={`font-semibold ${scan.valid ? 'text-emerald-700' : 'text-red-600'}`}>
                        {scan.valid ? '✓ Entry Verified' : '✕ Refused'}
                      </p>
                      <p className="text-[11px] text-[#717171] line-clamp-1">
                        {scan.ticket?.holderName || 'Unknown Visitor'} · {scan.ticket?.ticketNumber || 'Bad Token'}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-[#717171] shrink-0">
                      {scan.checkedInAt ? formatTime(scan.checkedInAt) : 'Just now'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

      </div>
    </div>
  );
};
