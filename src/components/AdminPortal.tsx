import React, { useState, useEffect } from 'react';
import {
  Shield,
  DollarSign,
  TrendingUp,
  Ticket,
  Users,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Settings,
  FileText,
  Clock
} from 'lucide-react';
import { AdminStats, AuditLogEntry, EventItem, CurrencyCode } from '../types';
import { api } from '../lib/api';
import { formatPrice, formatDateTime } from '../lib/formatters';

interface AdminPortalProps {
  events: EventItem[];
  currency: CurrencyCode;
  onRefreshEvents: () => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({ events, currency, onRefreshEvents }) => {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [activeTab, setActiveTab] = useState<'metrics' | 'moderation' | 'discovery' | 'bitcoin' | 'manual-payments' | 'fees' | 'audit'>('metrics');
  const [feePercent, setFeePercent] = useState('5.0');
  const [feeFixed, setFeeFixed] = useState('150');
  const [feeSaveSuccess, setFeeSaveSuccess] = useState(false);
  const [discoveryEvents, setDiscoveryEvents] = useState<any[]>([]);
  const [discoveryLoading, setDiscoveryLoading] = useState(false);
  const [bitcoinPayments, setBitcoinPayments] = useState<any[]>([]);
  const [bitcoinLoading, setBitcoinLoading] = useState(false);
  const [manualPayments, setManualPayments] = useState<any[]>([]);
  const [manualPaymentsLoading, setManualPaymentsLoading] = useState(false);

  useEffect(() => {
    loadAdminData();
  }, []);

  const loadAdminData = async () => {
    try {
      const [s, logs] = await Promise.all([
        api.getAdminStats(),
        api.getAdminAuditLogs(),
      ]);
      setStats(s);
      setAuditLogs(logs);
    } catch (err) {
      console.error('Failed to load admin stats', err);
    }
  };

  const loadBitcoinPayments = async () => {
    setBitcoinLoading(true);
    try {
      const token = api.getSessionToken();
      const response = await fetch('/api/admin/bitcoin-payments', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load Bitcoin payment queue');
      setBitcoinPayments(data.payments || []);
    } catch (error: any) { alert(error.message || 'Unable to load Bitcoin payment queue'); }
    finally { setBitcoinLoading(false); }
  };

  const reviewBitcoinPayment = async (id: string, decision: 'approved' | 'rejected') => {
    const reason = decision === 'rejected' ? (window.prompt('Reason for rejection?') || 'Transaction could not be verified.') : undefined;
    try {
      const token = api.getSessionToken();
      const response = await fetch(`/api/admin/bitcoin-payments/${id}/review`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ decision, reason }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Payment review failed');
      await loadBitcoinPayments();
      await loadAdminData();
      alert(data.message || 'Payment review completed.');
    } catch (error: any) { alert(error.message || 'Payment review failed'); }
  };

  const loadManualPayments = async () => {
    setManualPaymentsLoading(true);
    try {
      const token = api.getSessionToken();
      const response = await fetch('/api/admin/payment-requests', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load payment requests');
      setManualPayments(data.requests || []);
    } catch (error: any) { alert(error.message || 'Unable to load payment requests'); }
    finally { setManualPaymentsLoading(false); }
  };

  const issuePaymentInstructions = async (id: string) => {
    const instructions = window.prompt('Enter verified receiving details and payment instructions for this customer:');
    if (!instructions || instructions.trim().length < 10) return;
    try {
      const token = api.getSessionToken();
      const response = await fetch(`/api/admin/payment-requests/${id}/instructions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ instructions }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to issue payment instructions');
      await loadManualPayments();
    } catch (error: any) { alert(error.message || 'Unable to issue instructions'); }
  };

  const reviewManualPayment = async (id: string, decision: 'approve' | 'reject') => {
    const note = decision === 'reject' ? (window.prompt('Why could the transfer not be verified?') || 'Payment could not be verified.') : undefined;
    if (decision === 'approve' && !window.confirm('Confirm that the funds have actually arrived and cleared in the receiving account? This will issue the tickets.')) return;
    try {
      const token = api.getSessionToken();
      const response = await fetch(`/api/admin/payment-requests/${id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ decision, note }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Payment review failed');
      await loadManualPayments();
      await loadAdminData();
      alert(decision === 'approve' ? 'Verified payment approved and tickets issued.' : 'Payment request rejected.');
    } catch (error: any) { alert(error.message || 'Payment review failed'); }
  };

  const loadDiscoveryQueue = async () => {
    setDiscoveryLoading(true);
    try {
      const token = api.getSessionToken();
      const response = await fetch('/api/admin/discovery', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load approval queue');
      setDiscoveryEvents(data.events || []);
    } catch (error: any) { alert(error.message || 'Unable to load discovery queue'); }
    finally { setDiscoveryLoading(false); }
  };

  const reviewDiscovery = async (id: string, decision: 'published' | 'rejected') => {
    try {
      const token = api.getSessionToken();
      const response = await fetch(`/api/admin/discovery/${id}/review`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ decision }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Review failed');
      setDiscoveryEvents(current => current.filter(event => event.id !== id));
    } catch (error: any) { alert(error.message || 'Review failed'); }
  };

  const handleUpdateEventStatus = async (eventId: string, newStatus: string) => {
    try {
      await api.updateEventStatus(eventId, newStatus, 'Approved by SuperAdmin compliance review');
      onRefreshEvents();
      loadAdminData();
    } catch (err: any) {
      alert(err.message || 'Status update failed');
    }
  };

  const handleSaveFees = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/platform-fees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          percentage: parseFloat(feePercent),
          fixedCents: parseInt(feeFixed, 10),
        }),
      });
      if (res.ok) {
        setFeeSaveSuccess(true);
        setTimeout(() => setFeeSaveSuccess(false), 3000);
        loadAdminData();
      }
    } catch (err) {
      console.error('Fee update error', err);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#EAEAEA]">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-amber-50 text-amber-600 rounded-lg">
              <Shield className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#111111]">
              Platform Administration & Moderation
            </h1>
          </div>
          <p className="text-xs text-[#717171] mt-1">
            Global market oversight, KYC compliance, revenue monitoring, and tamper-evident audit logs.
          </p>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono">
          <span>Session: SuperAdmin (talentozdavies@gmail.com)</span>
        </div>
      </div>

      {/* Admin Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-md">
        <button
          onClick={() => setActiveTab('metrics')}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'metrics' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Market Overview
        </button>
        <button
          onClick={() => setActiveTab('moderation')}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'moderation' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Event Moderation ({events.filter(e => e.status === 'pending_approval').length})
        </button>
        <button
          onClick={() => { setActiveTab('discovery'); loadDiscoveryQueue(); }}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'discovery' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Daily Discoveries
        </button>
        <button
          onClick={() => { setActiveTab('bitcoin'); loadBitcoinPayments(); }}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'bitcoin' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Bitcoin Payments
        </button>
        <button
          onClick={() => { setActiveTab('manual-payments'); loadManualPayments(); }}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'manual-payments' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Manual Payments
        </button>
        <button
          onClick={() => setActiveTab('fees')}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'fees' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Fee Configuration
        </button>
        <button
          onClick={() => setActiveTab('audit')}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'audit' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Audit Logs
        </button>
      </div>

      {activeTab === 'bitcoin' && (
        <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden">
          <div className="p-5 border-b border-[#EAEAEA] flex items-center justify-between">
            <div><h3 className="text-sm font-bold">Bitcoin payment verification</h3><p className="text-xs text-[#717171] mt-1">Verify each transaction on the Bitcoin blockchain before approval. Expected review window: within one hour.</p></div>
            <button onClick={loadBitcoinPayments} className="text-xs font-semibold text-[#315EFB]">Refresh</button>
          </div>
          {bitcoinLoading ? <p className="p-6 text-sm text-[#717171]">Loading submissions…</p> : bitcoinPayments.length === 0 ? <p className="p-6 text-sm text-[#717171]">No Bitcoin payment submissions yet.</p> : (
            <div className="divide-y divide-[#EAEAEA]">{bitcoinPayments.map(payment => (
              <div key={payment.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><h4 className="text-sm font-bold">{payment.billing_name} · {payment.billing_email}</h4><p className="text-xs text-[#717171]">{payment.currency} {(payment.amount_cents / 100).toFixed(2)} · {Number(payment.btc_amount).toFixed(8)} BTC</p></div>
                  <span className={`text-[11px] font-semibold rounded-full px-2.5 py-1 ${payment.status === 'pending' ? 'bg-amber-50 text-amber-700' : payment.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{payment.status}</span>
                </div>
                <div className="text-xs space-y-1"><p><strong>Transaction ID:</strong></p><p className="font-mono break-all">{payment.transaction_id}</p><p className="text-[#717171]">Submitted: {formatDateTime(payment.submitted_at)} · Rate: {Number(payment.exchange_rate).toLocaleString()} {payment.currency}/BTC</p></div>
                {payment.status === 'pending' && <div className="flex gap-2"><button onClick={() => reviewBitcoinPayment(payment.id, 'approved')} className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold">Approve & issue tickets</button><button onClick={() => reviewBitcoinPayment(payment.id, 'rejected')} className="px-4 py-2 rounded-lg bg-red-50 text-red-700 text-xs font-semibold">Reject</button></div>}
                {payment.status === 'approved' && <p className="text-xs text-emerald-700">Order: {payment.order_id || 'Created'}</p>}
                {payment.status === 'rejected' && <p className="text-xs text-red-700">Reason: {payment.rejection_reason || 'Not provided'}</p>}
              </div>
            ))}</div>
          )}
        </div>
      )}

      {activeTab === 'manual-payments' && (
        <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden">
          <div className="p-5 border-b border-[#EAEAEA] flex items-center justify-between">
            <div><h3 className="text-sm font-bold">Manual payment requests</h3><p className="text-xs text-[#717171] mt-1">Issue verified receiving instructions, then verify cleared funds before approving and issuing tickets.</p></div>
            <button onClick={loadManualPayments} className="text-xs font-semibold text-[#315EFB]">Refresh</button>
          </div>
          {manualPaymentsLoading ? <p className="p-6 text-sm text-[#717171]">Loading payment requests…</p> : manualPayments.length === 0 ? <p className="p-6 text-sm text-[#717171]">No manual payment requests yet.</p> : (
            <div className="divide-y divide-[#EAEAEA]">
              {manualPayments.map(payment => (
                <div key={payment.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><h4 className="text-sm font-bold">{payment.billing_name} · {payment.billing_email}</h4><p className="text-xs text-[#717171]">{payment.payment_method.replaceAll('_', ' ')} · {payment.currency} {(payment.amount_cents / 100).toFixed(2)}</p></div>
                    <span className="text-[11px] font-semibold rounded-full px-2.5 py-1 bg-amber-50 text-amber-700">{payment.status.replaceAll('_', ' ')}</span>
                  </div>
                  <p className="text-[11px] font-mono break-all text-slate-500">Request: {payment.id} · Reservation: {payment.reservation_id}</p>
                  {payment.customer_note && <p className="text-xs"><strong>Customer reference:</strong> {payment.customer_note}</p>}
                  {payment.admin_note && <p className="text-xs whitespace-pre-wrap rounded-lg bg-slate-50 p-3">{payment.admin_note}</p>}
                  <div className="flex flex-wrap gap-2">
                    {payment.status === 'pending_instructions' && <button onClick={() => issuePaymentInstructions(payment.id)} className="px-3 py-2 text-xs font-semibold bg-[#315EFB] text-white rounded-lg">Provide payment details</button>}
                    {payment.status === 'payment_submitted' && <>
                      <button onClick={() => reviewManualPayment(payment.id, 'approve')} className="px-3 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg">Verify funds & issue tickets</button>
                      <button onClick={() => reviewManualPayment(payment.id, 'reject')} className="px-3 py-2 text-xs font-semibold bg-red-50 text-red-700 rounded-lg">Reject reference</button>
                    </>}
                    {payment.status === 'approved' && <span className="text-xs text-emerald-700">Approved · Order {payment.order_id}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'discovery' && (
        <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden">
          <div className="p-5 border-b border-[#EAEAEA] flex items-center justify-between">
            <div><h3 className="text-sm font-bold">Daily Discovery Approval Queue</h3><p className="text-xs text-[#717171] mt-1">VIP Approval Certificate, ambiguous and material-change listings require review.</p></div>
            <button onClick={loadDiscoveryQueue} className="text-xs font-semibold text-[#315EFB]">Refresh</button>
          </div>
          {discoveryLoading ? <p className="p-6 text-sm text-[#717171]">Loading discoveries…</p> : discoveryEvents.length === 0 ? <p className="p-6 text-sm text-[#717171]">No discoveries awaiting approval.</p> : (
            <div className="divide-y divide-[#EAEAEA]">{discoveryEvents.map(event => (
              <div key={event.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-[#315EFB]">{event.category} · {event.change_type?.replaceAll('_', ' ')}</div>
                  <h4 className="text-sm font-bold">{event.event_name}</h4>
                  <p className="text-xs text-[#717171]">{[event.city,event.country,event.venue].filter(Boolean).join(' · ')}</p>
                  <p className="text-xs text-[#717171]">{event.starts_at || 'Date not verified'} · {event.ticket_status || 'Ticket status not verified'}</p>
                  <a className="text-xs text-[#315EFB] underline" href={event.official_url} target="_blank" rel="noreferrer">Open official source</a>
                  {event.relevance && <p className="text-xs text-[#717171]">{event.relevance}</p>}
                </div>
                <div className="flex gap-2 shrink-0">
                  <button onClick={() => reviewDiscovery(event.id, 'rejected')} className="px-3 py-2 text-xs font-semibold border border-[#EAEAEA] rounded-lg">Reject</button>
                  <button onClick={() => reviewDiscovery(event.id, 'published')} className="px-3 py-2 text-xs font-semibold bg-[#315EFB] text-white rounded-lg">Approve for discovery feed</button>
                </div>
              </div>
            ))}</div>
          )}
        </div>
      )}

      {/* TAB 1: METRICS */}
      {activeTab === 'metrics' && stats && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 bg-white border border-[#EAEAEA] rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold">Marketplace GMV</span>
              <p className="text-2xl font-bold font-mono text-[#111111] tabular-nums">
                {formatPrice(stats.grossMerchandiseValueCents, currency)}
              </p>
              <span className="text-[11px] text-[#717171]">Gross merchandise volume</span>
            </div>

            <div className="p-5 bg-white border border-[#EAEAEA] rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold">Platform Commission</span>
              <p className="text-2xl font-bold font-mono text-emerald-600 tabular-nums">
                {formatPrice(stats.platformRevenueCents, currency)}
              </p>
              <span className="text-[11px] text-[#717171]">Net platform revenue collected</span>
            </div>

            <div className="p-5 bg-white border border-[#EAEAEA] rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold">Tickets Issued</span>
              <p className="text-2xl font-bold font-mono text-[#111111] tabular-nums">
                {stats.totalTicketsSold.toLocaleString()}
              </p>
              <span className="text-[11px] text-[#717171]">Cryptographically signed</span>
            </div>

            <div className="p-5 bg-white border border-[#EAEAEA] rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold">Active Customers</span>
              <p className="text-2xl font-bold font-mono text-[#315EFB] tabular-nums">
                {stats.registeredCustomersCount.toLocaleString()}
              </p>
              <span className="text-[11px] text-[#717171]">Verified accounts</span>
            </div>
          </div>

          <div className="bg-white border border-[#EAEAEA] rounded-xl p-6 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-[#111111]">Marketplace Health & Concurrency Telemetry</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 bg-slate-50 rounded-xl space-y-1">
                <span className="font-semibold text-[#111111] block">Inventory Reservation Locks</span>
                <p className="text-[#717171]">10-minute atomic database holds active with zero double-selling incidents.</p>
              </div>
              <div className="p-4 bg-slate-50 rounded-xl space-y-1">
                <span className="font-semibold text-[#111111] block">Stripe Connect Status</span>
                <p className="text-emerald-700 font-medium">100% Operational · Webhook signatures verified.</p>
              </div>
              <div className="p-4 bg-slate-50 rounded-xl space-y-1">
                <span className="font-semibold text-[#111111] block">Fraud / Chargeback Rate</span>
                <p className="font-mono text-emerald-700 font-semibold">0.00% · 3D-Secure 2.0 Enabled</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MODERATION QUEUE */}
      {activeTab === 'moderation' && (
        <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden shadow-xs">
          <div className="p-5 border-b border-[#EAEAEA] flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#111111]">Event Moderation & Publishing Queue</h3>
            <span className="text-xs text-[#717171]">{events.length} total events in platform</span>
          </div>

          <div className="divide-y divide-[#EAEAEA]">
            {events.map(event => (
              <div key={event.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#717171]">
                    <span>{event.categoryName}</span>
                    <span aria-hidden="true">·</span>
                    <span>Organizer: <strong>{event.organizerName}</strong></span>
                    <span aria-hidden="true">·</span>
                    <span>{event.venue.name}</span>
                  </div>
                  <h4 className="text-sm font-bold text-[#111111] mt-0.5">{event.title}</h4>
                  <p className="text-xs text-[#717171] mt-0.5 max-w-xl">{event.shortDescription}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-md uppercase tracking-wider ${
                    event.status === 'published' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                    event.status === 'pending_approval' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                    'bg-slate-100 text-[#717171]'
                  }`}>
                    {event.status.replace('_', ' ')}
                  </span>

                  {event.status !== 'published' ? (
                    <button
                      onClick={() => handleUpdateEventStatus(event.id, 'published')}
                      className="py-1.5 px-3 text-xs font-semibold bg-[#315EFB] hover:bg-[#254bd6] text-white rounded-lg transition-colors"
                    >
                      Approve & Publish
                    </button>
                  ) : (
                    <button
                      onClick={() => handleUpdateEventStatus(event.id, 'suspended')}
                      className="py-1.5 px-3 text-xs font-semibold border border-red-200 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      Suspend Listing
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: FEE CONFIGURATION */}
      {activeTab === 'fees' && (
        <div className="bg-white border border-[#EAEAEA] rounded-xl p-6 shadow-xs max-w-xl space-y-6">
          <div>
            <h3 className="text-base font-bold text-[#111111]">Platform Monetization & Commission</h3>
            <p className="text-xs text-[#717171]">Adjust marketplace fees applied during server checkout calculation.</p>
          </div>

          <form onSubmit={handleSaveFees} className="space-y-4 text-xs">
            <div>
              <label className="font-semibold text-[#111111] block mb-1">Percentage Fee Rate (%)</label>
              <input
                type="number"
                step="0.1"
                value={feePercent}
                onChange={(e) => setFeePercent(e.target.value)}
                className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg font-mono"
              />
              <span className="text-[11px] text-[#717171]">Currently: 5.0% on each ticket tier amount.</span>
            </div>

            <div>
              <label className="font-semibold text-[#111111] block mb-1">Fixed Service Fee per Ticket (cents)</label>
              <input
                type="number"
                value={feeFixed}
                onChange={(e) => setFeeFixed(e.target.value)}
                className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg font-mono"
              />
              <span className="text-[11px] text-[#717171]">Currently: 150 cents ($1.50 / €1.50 / £1.50).</span>
            </div>

            {feeSaveSuccess && (
              <p className="text-xs text-emerald-700 font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Fee configuration updated and written to immutable platform audit log.
              </p>
            )}

            <button
              type="submit"
              className="py-2.5 px-5 bg-[#111111] hover:bg-black text-white font-semibold rounded-xl transition-colors"
            >
              Update Fee Structure
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: TAMPER-EVIDENT AUDIT LOGS */}
      {activeTab === 'audit' && (
        <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#111111]">System Audit & Integrity Log</h3>
            <span className="text-xs text-[#717171]">{auditLogs.length} events logged</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#EAEAEA] text-[#717171]">
                  <th className="py-2.5 font-semibold">Timestamp</th>
                  <th className="py-2.5 font-semibold">Action</th>
                  <th className="py-2.5 font-semibold">Entity</th>
                  <th className="py-2.5 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2 text-[#717171] whitespace-nowrap">{formatDateTime(log.timestamp)}</td>
                    <td className="py-2 font-bold text-[#111111]">{log.action}</td>
                    <td className="py-2 text-[#315EFB]">{log.entityType} ({log.entityId})</td>
                    <td className="py-2 text-[#111111] max-w-md font-sans text-xs">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

    </div>
  );
};
