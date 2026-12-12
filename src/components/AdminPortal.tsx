import React, { useState, useEffect } from 'react';
import {
  Shield,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  Search,
} from 'lucide-react';
import {
  AdminStats,
  AuditLogEntry,
  EventItem,
  CurrencyCode,
  PaymentMethodConfig,
  VipExperienceItem,
  VipExperienceStatus,
  VipRequestRecord,
  VipRequestStatus,
  Order,
  Organizer,
  Profile,
  RefundRecord,
} from '../types';
import { api } from '../lib/api';
import { formatPrice, formatDateTime } from '../lib/formatters';

interface AdminPortalProps {
  events: EventItem[];
  currency: CurrencyCode;
  userEmail?: string;
  onRefreshEvents: () => void;
  onRefreshVip?: () => void;
}

type AdminTab =
  | 'metrics'
  | 'manual-payments'
  | 'bitcoin'
  | 'vip'
  | 'moderation'
  | 'orders'
  | 'discovery'
  | 'fees'
  | 'audit';

export const AdminPortal: React.FC<AdminPortalProps> = ({
  events,
  currency,
  userEmail,
  onRefreshEvents,
  onRefreshVip,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('metrics');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [systemStatus, setSystemStatus] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  // Feedback banner (replaces alert/confirm/prompt)
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Fees
  const [feePercent, setFeePercent] = useState('5.0');
  const [feeFixed, setFeeFixed] = useState('150');

  // Discovery queue
  const [discoveryEvents, setDiscoveryEvents] = useState<any[]>([]);
  const [discoveryLoading, setDiscoveryLoading] = useState(false);

  // Bitcoin queue
  const [bitcoinPayments, setBitcoinPayments] = useState<any[]>([]);
  const [bitcoinLoading, setBitcoinLoading] = useState(false);
  const [btcRejectTarget, setBtcRejectTarget] = useState<string | null>(null);
  const [btcRejectReason, setBtcRejectReason] = useState('');

  // Manual payments & method configs
  const [paymentMethodConfigs, setPaymentMethodConfigs] = useState<PaymentMethodConfig[]>([]);
  const [methodEdits, setMethodEdits] = useState<Record<string, { handle: string; instructions: string; enabled: boolean; configured: boolean }>>({});
  const [manualPayments, setManualPayments] = useState<any[]>([]);
  const [manualLoading, setManualLoading] = useState(false);
  const [instructionDrafts, setInstructionDrafts] = useState<Record<string, string>>({});
  const [confirmApproveId, setConfirmApproveId] = useState<string | null>(null);
  const [rejectManualId, setRejectManualId] = useState<string | null>(null);
  const [rejectManualReason, setRejectManualReason] = useState('');

  // VIP Experiences & Requests
  const [vipExperiences, setVipExperiences] = useState<VipExperienceItem[]>([]);
  const [vipSearch, setVipSearch] = useState('');
  const [vipDrafts, setVipDrafts] = useState<Record<string, { priceDollars: string; status: VipExperienceStatus }>>({});
  const [vipRequests, setVipRequests] = useState<VipRequestRecord[]>([]);
  const [vipRequestDrafts, setVipRequestDrafts] = useState<Record<string, { status: VipRequestStatus; adminNote: string }>>({});

  // Organizers, Orders, Customers, Refunds
  const [organizers, setOrganizers] = useState<Organizer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Profile[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [refundTicketInput, setRefundTicketInput] = useState('');
  const [refundReasonInput, setRefundReasonInput] = useState('');

  useEffect(() => {
    loadAdminData();
  }, []);

  const loadAdminData = async () => {
    try {
      const [s, logs, sys] = await Promise.all([
        api.getAdminStats(),
        api.getAdminAuditLogs(),
        api.getSystemStatus(),
      ]);
      setStats(s);
      setAuditLogs(logs);
      setSystemStatus(sys);
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Unable to load admin metrics.' });
    }
  };

  const loadManualPaymentsAndConfigs = async () => {
    setManualLoading(true);
    try {
      const [{ methods }, requests] = await Promise.all([
        api.getAdminPaymentMethods(),
        api.getAdminManualPayments(),
      ]);
      setPaymentMethodConfigs(methods);
      const nextEdits: Record<string, { handle: string; instructions: string; enabled: boolean; configured: boolean }> = {};
      for (const m of methods) {
        nextEdits[m.method] = {
          handle: m.handle || '',
          instructions: m.instructions || '',
          enabled: m.enabled,
          configured: m.configured,
        };
      }
      setMethodEdits(nextEdits);
      setManualPayments(requests);
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Unable to load manual payment data.' });
    } finally {
      setManualLoading(false);
    }
  };

  const savePaymentMethodConfig = async (method: PaymentMethodConfig['method']) => {
    const draft = methodEdits[method];
    if (!draft) return;
    try {
      await api.updateAdminPaymentMethod(method, draft);
      setFeedback({ kind: 'success', message: `Saved ${method.replaceAll('_', ' ')} payment configuration.` });
      await loadManualPaymentsAndConfigs();
      await loadAdminData();
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Failed to save payment configuration.' });
    }
  };

  const issuePaymentInstructions = async (id: string) => {
    const instructions = (instructionDrafts[id] || '').trim();
    if (instructions.length < 10) {
      setFeedback({ kind: 'error', message: 'Enter complete payment instructions (at least 10 characters).' });
      return;
    }
    try {
      await api.issueManualPaymentInstructions(id, instructions);
      setFeedback({ kind: 'success', message: 'Verified receiving instructions sent to the customer.' });
      setInstructionDrafts((prev) => ({ ...prev, [id]: '' }));
      await loadManualPaymentsAndConfigs();
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Unable to issue instructions.' });
    }
  };

  const handleReviewManualPayment = async (id: string, decision: 'approve' | 'reject') => {
    try {
      await api.reviewManualPayment(
        id,
        decision,
        decision === 'reject' ? rejectManualReason.trim() || 'Payment could not be verified.' : undefined
      );
      setConfirmApproveId(null);
      setRejectManualId(null);
      setRejectManualReason('');
      setFeedback({
        kind: 'success',
        message: decision === 'approve' ? 'Verified funds approved and digital tickets issued.' : 'Payment request rejected and reservation released.',
      });
      await loadManualPaymentsAndConfigs();
      await loadAdminData();
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Payment review failed.' });
    }
  };

  const loadBitcoinPayments = async () => {
    setBitcoinLoading(true);
    try {
      const payments = await api.getAdminBitcoinPayments();
      setBitcoinPayments(payments);
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Unable to load Bitcoin submissions.' });
    } finally {
      setBitcoinLoading(false);
    }
  };

  const handleVerifyBitcoinChain = async (id: string) => {
    try {
      const res = await api.verifyBitcoinChain(id);
      setFeedback({
        kind: 'success',
        message: `Chain check (${res.chainCheck.explorer}): ${res.chainCheck.note}`,
      });
      await loadBitcoinPayments();
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Blockchain verification check failed.' });
    }
  };

  const handleReviewBitcoin = async (id: string, decision: 'approved' | 'rejected') => {
    try {
      const res = await api.reviewBitcoinPayment(
        id,
        decision,
        decision === 'rejected' ? btcRejectReason.trim() || 'Transaction could not be verified.' : undefined
      );
      setBtcRejectTarget(null);
      setBtcRejectReason('');
      setFeedback({ kind: 'success', message: res.message || 'Bitcoin submission updated.' });
      await loadBitcoinPayments();
      await loadAdminData();
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Bitcoin review failed.' });
    }
  };

  const loadVipManagement = async () => {
    try {
      const [experiences, requests] = await Promise.all([
        api.getVipExperiences(),
        api.getAdminVipRequests(),
      ]);
      setVipExperiences(experiences);
      const nextDrafts: Record<string, { priceDollars: string; status: VipExperienceStatus }> = {};
      for (const exp of experiences) {
        nextDrafts[exp.id] = {
          priceDollars: String(Math.round(exp.basePriceCents / 100)),
          status: exp.status,
        };
      }
      setVipDrafts(nextDrafts);
      setVipRequests(requests);
      const nextReqDrafts: Record<string, { status: VipRequestStatus; adminNote: string }> = {};
      for (const req of requests) {
        nextReqDrafts[req.id] = {
          status: req.status,
          adminNote: req.adminNote || '',
        };
      }
      setVipRequestDrafts(nextReqDrafts);
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Unable to load VIP Approval Certificate records.' });
    }
  };

  const handleSaveVipListing = async (id: string) => {
    const draft = vipDrafts[id];
    if (!draft) return;
    const priceCents = Math.round(parseFloat(draft.priceDollars || '0') * 100);
    if (!Number.isFinite(priceCents) || priceCents < 0) {
      setFeedback({ kind: 'error', message: 'Enter a valid guide price.' });
      return;
    }
    try {
      await api.updateAdminVipExperience(id, { basePriceCents: priceCents, status: draft.status });
      setFeedback({ kind: 'success', message: 'VIP Approval Certificate guide pricing and status updated.' });
      await loadVipManagement();
      if (onRefreshVip) onRefreshVip();
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Failed to update VIP listing.' });
    }
  };

  const handleUpdateVipRequest = async (id: string) => {
    const draft = vipRequestDrafts[id];
    if (!draft) return;
    try {
      await api.reviewAdminVipRequest(id, draft.status, draft.adminNote);
      setFeedback({ kind: 'success', message: `VIP Approval Certificate request updated to ${draft.status.replaceAll('_', ' ')}.` });
      await loadVipManagement();
      await loadAdminData();
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Failed to update VIP request.' });
    }
  };

  const loadModerationAndOrganizers = async () => {
    try {
      const orgs = await api.getAdminOrganizers();
      setOrganizers(orgs);
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Unable to load organizers.' });
    }
  };

  const loadOrdersCustomersRefunds = async () => {
    try {
      const [ords, custs, refs] = await Promise.all([
        api.getAdminOrders(),
        api.getAdminCustomers(),
        api.getAdminRefunds(),
      ]);
      setOrders(ords);
      setCustomers(custs);
      setRefunds(refs);
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Unable to load orders and customers.' });
    }
  };

  const handleAdminRefundTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTicketInput.trim()) return;
    try {
      const msg = await api.adminRefundTicket(refundTicketInput.trim(), refundReasonInput.trim() || 'Administrative refund');
      setFeedback({ kind: 'success', message: msg });
      setRefundTicketInput('');
      setRefundReasonInput('');
      await loadOrdersCustomersRefunds();
      await loadAdminData();
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Refund failed.' });
    }
  };

  const loadDiscoveryQueue = async () => {
    setDiscoveryLoading(true);
    try {
      const evts = await api.getAdminDiscoveryQueue();
      setDiscoveryEvents(evts);
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Unable to load discovery queue.' });
    } finally {
      setDiscoveryLoading(false);
    }
  };

  const reviewDiscovery = async (id: string, decision: 'published' | 'rejected') => {
    try {
      await api.reviewAdminDiscovery(id, decision);
      setDiscoveryEvents((current) => current.filter((event) => event.id !== id));
      setFeedback({ kind: 'success', message: `Discovery listing marked as ${decision}.` });
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Review failed.' });
    }
  };

  const handleUpdateEventStatus = async (eventId: string, newStatus: string) => {
    try {
      await api.updateEventStatus(eventId, newStatus, 'Administrative moderation decision');
      setFeedback({ kind: 'success', message: `Event status updated to ${newStatus.replaceAll('_', ' ')}.` });
      onRefreshEvents();
      loadAdminData();
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Status update failed.' });
    }
  };

  const handleVerifyOrganizer = async (orgId: string, status: 'verified' | 'rejected') => {
    try {
      await api.verifyOrganizer(orgId, status, `Admin KYC status set to ${status}`);
      setFeedback({ kind: 'success', message: `Organizer KYC status set to ${status}.` });
      await loadModerationAndOrganizers();
      await loadAdminData();
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Organizer update failed.' });
    }
  };

  const handleSaveFees = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.updatePlatformFees(parseFloat(feePercent), parseInt(feeFixed, 10));
      setFeedback({ kind: 'success', message: 'Platform fee configuration updated and logged.' });
      await loadAdminData();
    } catch (err: any) {
      setFeedback({ kind: 'error', message: err.message || 'Fee update failed.' });
    }
  };

  const filteredVipExperiences = vipExperiences.filter(
    (v) =>
      v.celebrityName.toLowerCase().includes(vipSearch.toLowerCase()) ||
      v.categoryLabel.toLowerCase().includes(vipSearch.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#EAEAEA]">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-amber-50 text-amber-600 rounded-lg">
              <Shield className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#111111]">
              Platform Administration & Governance
            </h1>
          </div>
          <p className="text-xs text-[#717171] mt-1">
            Payment verification, VIP Approval Certificates, event moderation, organizer KYC, and immutable audit logs.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#717171] font-mono">
          <span>Session: SuperAdmin ({userEmail || 'admin@alltickets.store'})</span>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="text-[#717171] hover:text-[#111111]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Full-width wrapping tab bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-full">
        <button
          onClick={() => setActiveTab('metrics')}
          className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'metrics' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Overview & Health
        </button>
        <button
          onClick={() => { setActiveTab('manual-payments'); loadManualPaymentsAndConfigs(); }}
          className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'manual-payments' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Manual Payments & Methods
        </button>
        <button
          onClick={() => { setActiveTab('bitcoin'); loadBitcoinPayments(); }}
          className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'bitcoin' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Bitcoin Queue
        </button>
        <button
          onClick={() => { setActiveTab('vip'); loadVipManagement(); }}
          className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'vip' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          VIP Approval Certificates
        </button>
        <button
          onClick={() => { setActiveTab('moderation'); loadModerationAndOrganizers(); }}
          className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'moderation' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Events & Organizers ({events.filter((e) => e.status === 'pending_approval').length})
        </button>
        <button
          onClick={() => { setActiveTab('orders'); loadOrdersCustomersRefunds(); }}
          className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'orders' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Orders, Refunds & Users
        </button>
        <button
          onClick={() => { setActiveTab('discovery'); loadDiscoveryQueue(); }}
          className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'discovery' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Daily Discoveries
        </button>
        <button
          onClick={() => setActiveTab('fees')}
          className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'fees' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Fees
        </button>
        <button
          onClick={() => setActiveTab('audit')}
          className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'audit' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171] hover:text-[#111111]'
          }`}
        >
          Audit Logs
        </button>
      </div>

      {/* TAB 1: OVERVIEW & REAL SYSTEM STATUS */}
      {activeTab === 'metrics' && stats && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 bg-white border border-[#EAEAEA] rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold">Marketplace GMV</span>
              <p className="text-2xl font-bold font-mono text-[#111111] tabular-nums">
                {formatPrice(stats.grossMerchandiseValueCents, currency)}
              </p>
              <span className="text-[11px] text-[#717171]">Paid orders total</span>
            </div>

            <div className="p-5 bg-white border border-[#EAEAEA] rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold">Platform Commission</span>
              <p className="text-2xl font-bold font-mono text-emerald-600 tabular-nums">
                {formatPrice(stats.platformRevenueCents, currency)}
              </p>
              <span className="text-[11px] text-[#717171]">Collected service fees</span>
            </div>

            <div className="p-5 bg-white border border-[#EAEAEA] rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold">Tickets Issued</span>
              <p className="text-2xl font-bold font-mono text-[#111111] tabular-nums">
                {stats.totalTicketsSold.toLocaleString()}
              </p>
              <span className="text-[11px] text-[#717171]">HMAC-signed barcode passes</span>
            </div>

            <div className="p-5 bg-white border border-[#EAEAEA] rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[#717171] font-semibold">Registered Profiles</span>
              <p className="text-2xl font-bold font-mono text-[#315EFB] tabular-nums">
                {stats.registeredCustomersCount.toLocaleString()}
              </p>
              <span className="text-[11px] text-[#717171]">{stats.registeredOrganizersCount} registered organizers</span>
            </div>
          </div>

          {systemStatus && (
            <div className="bg-white border border-[#EAEAEA] rounded-xl p-6 shadow-xs space-y-4">
              <h3 className="text-sm font-bold text-[#111111]">Runtime Integration & Security Diagnostics</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-4 bg-slate-50 rounded-xl space-y-1 border border-[#EAEAEA]">
                  <span className="font-semibold text-[#111111] block">Database Persistence</span>
                  <p className="text-[#717171]">
                    Supabase: <strong>{systemStatus.database?.supabaseConfigured ? 'Configured' : 'Not configured (Local encrypted JSON store active)'}</strong>
                  </p>
                  <p className="text-[11px] text-[#717171]">
                    Connection: {systemStatus.database?.connectionTest?.ok ? 'Connected' : systemStatus.database?.connectionTest?.error || 'Local mode'}
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl space-y-1 border border-[#EAEAEA]">
                  <span className="font-semibold text-[#111111] block">Payment Integrations</span>
                  <p className="text-[#717171]">
                    Stripe / Apple Pay: <strong>{systemStatus.payments?.stripeConfigured ? 'Live Configured' : 'Unconfigured (Bitcoin & Manual Transfers Active)'}</strong>
                  </p>
                  <p className="font-mono text-[11px] text-[#111111] break-all">
                    BTC: {systemStatus.payments?.bitcoinAddress}
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl space-y-1 border border-[#EAEAEA]">
                  <span className="font-semibold text-[#111111] block">Email & Cryptographic Keys</span>
                  <p className="text-[#717171]">
                    Resend Email: <strong>{systemStatus.email?.resendConfigured ? 'Active' : 'Not configured'}</strong>
                  </p>
                  <p className="text-[11px] text-[#717171]">
                    Session Secret: {systemStatus.security?.sessionSecretConfigured ? 'Env set' : 'Ephemeral dev key'} · Ticket HMAC: Active
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MANUAL PAYMENTS & RECEIVING DETAILS CONFIG */}
      {activeTab === 'manual-payments' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden">
            <div className="p-5 border-b border-[#EAEAEA] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Configured Payment Methods & Receiving Instructions</h3>
                <p className="text-xs text-[#717171] mt-1">
                  Configure global receiving handles/instructions per method so verified checkout directions appear immediately, or leave unconfigured to require manual approval per request.
                </p>
              </div>
              <button onClick={loadManualPaymentsAndConfigs} className="text-xs font-semibold text-[#315EFB]">
                Refresh
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5">
              {paymentMethodConfigs.map((cfg) => {
                const edit = methodEdits[cfg.method] || { handle: cfg.handle, instructions: cfg.instructions, enabled: cfg.enabled, configured: cfg.configured };
                return (
                  <div key={cfg.method} className="p-4 rounded-xl border border-[#EAEAEA] bg-slate-50 space-y-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-[#111111]">{cfg.label}</h4>
                        <span className="text-[11px] text-[#717171]">{cfg.group}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={edit.enabled}
                            onChange={(e) => setMethodEdits((prev) => ({ ...prev, [cfg.method]: { ...edit, enabled: e.target.checked } }))}
                          />
                          <span>Enabled</span>
                        </label>
                        {cfg.method !== 'bitcoin' && cfg.method !== 'apple_pay' && (
                          <label className="flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={edit.configured}
                              onChange={(e) => setMethodEdits((prev) => ({ ...prev, [cfg.method]: { ...edit, configured: e.target.checked } }))}
                            />
                            <span>Show at Checkout</span>
                          </label>
                        )}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={edit.handle}
                      readOnly={cfg.method === 'bitcoin'}
                      onChange={(e) => setMethodEdits((prev) => ({ ...prev, [cfg.method]: { ...edit, handle: e.target.value } }))}
                      placeholder="Official handle / tag / address (e.g. $AllTicketsOfficial)"
                      className="w-full px-2.5 py-1.5 border border-[#EAEAEA] rounded-lg bg-white font-mono"
                    />
                    <textarea
                      rows={2}
                      value={edit.instructions}
                      onChange={(e) => setMethodEdits((prev) => ({ ...prev, [cfg.method]: { ...edit, instructions: e.target.value } }))}
                      placeholder="Verified payment instructions shown to customers"
                      className="w-full px-2.5 py-1.5 border border-[#EAEAEA] rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => savePaymentMethodConfig(cfg.method)}
                      className="px-3 py-1.5 bg-[#111111] text-white rounded-lg font-semibold"
                    >
                      Save {cfg.label} Settings
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden">
            <div className="p-5 border-b border-[#EAEAEA] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Customer Manual Payment Requests</h3>
                <p className="text-xs text-[#717171] mt-1">
                  Issue verified receiving details, then verify cleared funds before approving and issuing tickets.
                </p>
              </div>
              <button onClick={loadManualPaymentsAndConfigs} className="text-xs font-semibold text-[#315EFB]">Refresh</button>
            </div>
            {manualLoading ? (
              <p className="p-6 text-sm text-[#717171]">Loading payment requests…</p>
            ) : manualPayments.length === 0 ? (
              <p className="p-6 text-sm text-[#717171]">No manual payment requests yet.</p>
            ) : (
              <div className="divide-y divide-[#EAEAEA]">
                {manualPayments.map((payment) => (
                  <div key={payment.id} className="p-5 space-y-3 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-[#111111]">{payment.billing_name} · {payment.billing_email}</h4>
                        <p className="text-[#717171]">
                          {payment.payment_method.replaceAll('_', ' ')} · {payment.currency} {(payment.amount_cents / 100).toFixed(2)}
                        </p>
                      </div>
                      <span className="text-[11px] font-semibold rounded-md px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 uppercase">
                        {payment.status.replaceAll('_', ' ')}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono break-all text-slate-500">
                      Request: {payment.id} · Reservation: {payment.reservation_id}
                    </p>
                    {payment.customer_note && <p><strong>Customer reference:</strong> {payment.customer_note}</p>}
                    {payment.admin_note && <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 border border-[#EAEAEA]">{payment.admin_note}</p>}

                    {payment.status === 'pending_instructions' && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={instructionDrafts[payment.id] || ''}
                          onChange={(e) => setInstructionDrafts((prev) => ({ ...prev, [payment.id]: e.target.value }))}
                          placeholder="Enter verified receiving instructions (min. 10 chars)..."
                          className="flex-1 px-3 py-2 border border-[#EAEAEA] rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => issuePaymentInstructions(payment.id)}
                          className="px-3.5 py-2 font-semibold bg-[#315EFB] text-white rounded-lg shrink-0"
                        >
                          Send Instructions
                        </button>
                      </div>
                    )}

                    {payment.status === 'payment_submitted' && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-2">
                          {confirmApproveId === payment.id ? (
                            <div className="flex items-center gap-2 p-2 bg-emerald-50 border border-emerald-200 rounded-lg">
                              <span className="text-emerald-900 font-semibold">Confirm funds cleared in receiving account?</span>
                              <button
                                type="button"
                                onClick={() => handleReviewManualPayment(payment.id, 'approve')}
                                className="px-3 py-1 bg-emerald-600 text-white rounded font-semibold"
                              >
                                Confirm & Issue Tickets
                              </button>
                              <button type="button" onClick={() => setConfirmApproveId(null)} className="px-2 py-1 text-[#717171]">
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmApproveId(payment.id)}
                              className="px-3 py-2 font-semibold bg-emerald-600 text-white rounded-lg"
                            >
                              Verify Funds & Issue Tickets
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setRejectManualId(payment.id);
                              setRejectManualReason('');
                            }}
                            className="px-3 py-2 font-semibold bg-red-50 text-red-700 border border-red-200 rounded-lg"
                          >
                            Reject Reference
                          </button>
                        </div>

                        {rejectManualId === payment.id && (
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={rejectManualReason}
                              onChange={(e) => setRejectManualReason(e.target.value)}
                              placeholder="Reason payment could not be verified..."
                              className="flex-1 px-3 py-1.5 border border-red-200 rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={() => handleReviewManualPayment(payment.id, 'reject')}
                              className="px-3 py-1.5 bg-red-600 text-white rounded-lg font-semibold"
                            >
                              Confirm Rejection
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {payment.status === 'approved' && (
                      <span className="text-emerald-700 font-semibold">Approved · Order {payment.order_id}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BITCOIN QUEUE WITH LIVE BLOCKCHAIN CHECK */}
      {activeTab === 'bitcoin' && (
        <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden">
          <div className="p-5 border-b border-[#EAEAEA] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold">Bitcoin Payment Verification Queue</h3>
              <p className="text-xs text-[#717171] mt-1">
                Verify transaction output to <span className="font-mono">1PVuR8mbkTpJXuGoVZGnZJNxdWKh1j7Anm</span> and confirmation count on-chain before approving tickets.
              </p>
            </div>
            <button onClick={loadBitcoinPayments} className="text-xs font-semibold text-[#315EFB]">Refresh</button>
          </div>
          {bitcoinLoading ? (
            <p className="p-6 text-sm text-[#717171]">Loading submissions…</p>
          ) : bitcoinPayments.length === 0 ? (
            <p className="p-6 text-sm text-[#717171]">No Bitcoin payment submissions yet.</p>
          ) : (
            <div className="divide-y divide-[#EAEAEA]">
              {bitcoinPayments.map((payment) => (
                <div key={payment.id} className="p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-[#111111]">{payment.billing_name} · {payment.billing_email}</h4>
                      <p className="text-[#717171]">
                        {payment.currency} {(payment.amount_cents / 100).toFixed(2)} · <strong className="font-mono">{Number(payment.btc_amount).toFixed(8)} BTC</strong>
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold rounded-md px-2.5 py-1 uppercase border ${
                        payment.status === 'pending'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : payment.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-red-50 text-red-700 border-red-200'
                      }`}
                    >
                      {payment.status}
                    </span>
                  </div>

                  <div className="space-y-1 bg-slate-50 p-3 rounded-lg border border-[#EAEAEA]">
                    <p><strong>txID:</strong> <span className="font-mono break-all">{payment.transaction_id}</span></p>
                    <p className="text-[#717171]">
                      Submitted: {formatDateTime(payment.submitted_at)} · Rate: {Number(payment.exchange_rate).toLocaleString()} {payment.currency}/BTC
                    </p>
                    <p className="text-[#111111]">
                      On-chain check: <strong>{payment.blockchain_verified ? 'Verified match' : 'Not verified'}</strong> · Confirmations: {payment.confirmations || 0} · Output sats: {payment.detected_sats || 0}
                    </p>
                    {payment.verification_note && <p className="text-[#717171]">{payment.verification_note}</p>}
                  </div>

                  {payment.status === 'pending' && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleVerifyBitcoinChain(payment.id)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#EAEAEA] bg-white font-semibold text-[#315EFB]"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Check Blockchain</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewBitcoin(payment.id, 'approved')}
                          className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold"
                        >
                          Approve & Issue Tickets
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBtcRejectTarget(payment.id);
                            setBtcRejectReason('');
                          }}
                          className="px-4 py-2 rounded-lg bg-red-50 text-red-700 border border-red-200 font-semibold"
                        >
                          Reject
                        </button>
                      </div>

                      {btcRejectTarget === payment.id && (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={btcRejectReason}
                            onChange={(e) => setBtcRejectReason(e.target.value)}
                            placeholder="Reason for rejecting this Bitcoin transaction..."
                            className="flex-1 px-3 py-1.5 border border-red-200 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() => handleReviewBitcoin(payment.id, 'rejected')}
                            className="px-3 py-1.5 bg-red-600 text-white rounded-lg font-semibold"
                          >
                            Confirm Rejection
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {payment.status === 'approved' && <p className="text-emerald-700 font-semibold">Order: {payment.order_id || 'Created'}</p>}
                  {payment.status === 'rejected' && <p className="text-red-700">Reason: {payment.rejection_reason || 'Not provided'}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: VIP APPROVAL CERTIFICATES & REQUESTS */}
      {activeTab === 'vip' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden">
            <div className="p-5 border-b border-[#EAEAEA] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Customer VIP Approval Certificate Requests</h3>
                <p className="text-xs text-[#717171] mt-1">
                  Review and update request workflow status (Pending Approval, Approved, Rejected, Fulfillment In Progress, Completed, Refunded).
                </p>
              </div>
              <button onClick={loadVipManagement} className="text-xs font-semibold text-[#315EFB]">Refresh</button>
            </div>
            {vipRequests.length === 0 ? (
              <p className="p-6 text-xs text-[#717171]">No customer VIP Approval Certificate requests submitted yet.</p>
            ) : (
              <div className="divide-y divide-[#EAEAEA]">
                {vipRequests.map((req) => {
                  const draft = vipRequestDrafts[req.id] || { status: req.status, adminNote: req.adminNote || '' };
                  return (
                    <div key={req.id} className="p-5 space-y-3 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-[#111111]">{req.celebrityName} · {req.applicantName}</h4>
                          <p className="text-[#717171]">
                            {req.applicantEmail} · Guide Price: {formatPrice(req.quotedPriceCents, req.currency)}
                            {req.preferredCity ? ` · ${req.preferredCity}` : ''}
                            {req.preferredDates ? ` · ${req.preferredDates}` : ''}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] px-2 py-1 rounded bg-slate-100 text-[#111111]">
                          {req.id}
                        </span>
                      </div>
                      {req.packageNotes && <p className="text-[#717171]">Applicant notes: {req.packageNotes}</p>}
                      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                        <select
                          value={draft.status}
                          onChange={(e) =>
                            setVipRequestDrafts((prev) => ({
                              ...prev,
                              [req.id]: { ...draft, status: e.target.value as VipRequestStatus },
                            }))
                          }
                          className="px-3 py-2 border border-[#EAEAEA] rounded-lg bg-white font-semibold"
                        >
                          <option value="pending_approval">Pending Approval</option>
                          <option value="approved">Approved</option>
                          <option value="rejected">Rejected</option>
                          <option value="fulfillment_in_progress">Fulfillment In Progress</option>
                          <option value="completed">Completed</option>
                          <option value="refunded">Refunded</option>
                        </select>
                        <input
                          type="text"
                          value={draft.adminNote}
                          onChange={(e) =>
                            setVipRequestDrafts((prev) => ({
                              ...prev,
                              [req.id]: { ...draft, adminNote: e.target.value },
                            }))
                          }
                          placeholder="Concierge / admin verification note..."
                          className="flex-1 px-3 py-2 border border-[#EAEAEA] rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateVipRequest(req.id)}
                          className="px-4 py-2 bg-[#315EFB] text-white font-semibold rounded-lg shrink-0"
                        >
                          Update Status
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden">
            <div className="p-5 border-b border-[#EAEAEA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold">VIP Approval Certificate Guide Pricing & Availability ({vipExperiences.length})</h3>
                <p className="text-xs text-[#717171]">Edit guide prices (USD) and request availability directly.</p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#717171]" />
                <input
                  type="text"
                  value={vipSearch}
                  onChange={(e) => setVipSearch(e.target.value)}
                  placeholder="Filter celebrity name..."
                  className="w-full text-xs pl-8 pr-3 py-2 border border-[#EAEAEA] rounded-lg"
                />
              </div>
            </div>
            <div className="divide-y divide-[#EAEAEA]">
              {filteredVipExperiences.map((vip) => {
                const draft = vipDrafts[vip.id] || { priceDollars: String(Math.round(vip.basePriceCents / 100)), status: vip.status };
                return (
                  <div key={vip.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-bold text-[#111111]">{vip.celebrityName}</p>
                      <p className="text-[#717171]">{vip.categoryLabel}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-1">
                        <span className="text-[#717171]">$</span>
                        <input
                          type="number"
                          min="0"
                          value={draft.priceDollars}
                          onChange={(e) =>
                            setVipDrafts((prev) => ({
                              ...prev,
                              [vip.id]: { ...draft, priceDollars: e.target.value },
                            }))
                          }
                          className="w-24 px-2.5 py-1.5 border border-[#EAEAEA] rounded-lg font-mono"
                        />
                      </label>
                      <select
                        value={draft.status}
                        onChange={(e) =>
                          setVipDrafts((prev) => ({
                            ...prev,
                            [vip.id]: { ...draft, status: e.target.value as VipExperienceStatus },
                          }))
                        }
                        className="px-2.5 py-1.5 border border-[#EAEAEA] rounded-lg bg-white"
                      >
                        <option value="available_for_request">Available for request</option>
                        <option value="pending_approval">Pending approval</option>
                        <option value="unavailable">Unavailable</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleSaveVipListing(vip.id)}
                        className="px-3 py-1.5 bg-[#111111] text-white font-semibold rounded-lg"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: EVENT MODERATION & ORGANIZER KYC */}
      {activeTab === 'moderation' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden shadow-xs">
            <div className="p-5 border-b border-[#EAEAEA] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#111111]">Event Moderation & Publishing Queue</h3>
              <span className="text-xs text-[#717171]">{events.length} catalog events</span>
            </div>
            <div className="divide-y divide-[#EAEAEA]">
              {events.map((event) => (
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
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-md uppercase tracking-wider ${
                        event.status === 'published'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : event.status === 'pending_approval'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-slate-100 text-[#717171]'
                      }`}
                    >
                      {event.status.replace('_', ' ')}
                    </span>
                    {event.status !== 'published' ? (
                      <button
                        onClick={() => handleUpdateEventStatus(event.id, 'published')}
                        className="py-1.5 px-3 text-xs font-semibold bg-[#315EFB] hover:bg-[#254bd6] text-white rounded-lg"
                      >
                        Approve & Publish
                      </button>
                    ) : (
                      <button
                        onClick={() => handleUpdateEventStatus(event.id, 'suspended')}
                        className="py-1.5 px-3 text-xs font-semibold border border-red-200 text-red-600 hover:bg-red-50 rounded-lg"
                      >
                        Suspend
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden shadow-xs">
            <div className="p-5 border-b border-[#EAEAEA] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#111111]">Organizer KYC Verification</h3>
              <span className="text-xs text-[#717171]">{organizers.length} organizers</span>
            </div>
            <div className="divide-y divide-[#EAEAEA]">
              {organizers.map((org) => (
                <div key={org.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                  <div>
                    <h4 className="text-sm font-bold text-[#111111]">{org.businessName}</h4>
                    <p className="text-[#717171]">{org.businessEmail} · {org.country} · Commission: {org.commissionRatePercentage}%</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2.5 py-1 rounded-md border border-[#EAEAEA] bg-slate-50 uppercase font-semibold">
                      {org.verificationStatus}
                    </span>
                    {org.verificationStatus !== 'verified' && (
                      <button
                        type="button"
                        onClick={() => handleVerifyOrganizer(org.id, 'verified')}
                        className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-semibold"
                      >
                        Verify KYC
                      </button>
                    )}
                    {org.verificationStatus !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => handleVerifyOrganizer(org.id, 'rejected')}
                        className="px-3 py-1.5 bg-red-50 text-red-700 border border-red-200 rounded-lg font-semibold"
                      >
                        Reject
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: ORDERS, REFUNDS & CUSTOMERS */}
      {activeTab === 'orders' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#EAEAEA] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#111111]">Issue Ticket Refund</h3>
              <button onClick={loadOrdersCustomersRefunds} className="text-xs font-semibold text-[#315EFB]">Refresh</button>
            </div>
            <form onSubmit={handleAdminRefundTicket} className="flex flex-col sm:flex-row gap-2 text-xs">
              <input
                type="text"
                required
                value={refundTicketInput}
                onChange={(e) => setRefundTicketInput(e.target.value)}
                placeholder="Ticket ID (e.g. tkt-...)"
                className="sm:w-64 px-3 py-2 border border-[#EAEAEA] rounded-lg font-mono"
              />
              <input
                type="text"
                value={refundReasonInput}
                onChange={(e) => setRefundReasonInput(e.target.value)}
                placeholder="Refund reason..."
                className="flex-1 px-3 py-2 border border-[#EAEAEA] rounded-lg"
              />
              <button type="submit" className="px-4 py-2 bg-[#111111] text-white font-semibold rounded-lg">
                Process Refund
              </button>
            </form>
          </div>

          <div className="bg-white border border-[#EAEAEA] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#111111]">All Verified Orders ({orders.length})</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#EAEAEA] text-[#717171]">
                    <th className="py-2">Order #</th>
                    <th className="py-2">Customer</th>
                    <th className="py-2">Event</th>
                    <th className="py-2">Method</th>
                    <th className="py-2">Total</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Ticket IDs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((ord) => (
                    <tr key={ord.id}>
                      <td className="py-2 font-mono font-bold">{ord.orderNumber}</td>
                      <td className="py-2">{ord.billingName} ({ord.billingEmail})</td>
                      <td className="py-2 max-w-xs truncate">{ord.eventTitle}</td>
                      <td className="py-2 font-mono">{ord.paymentMethod || 'verified'}</td>
                      <td className="py-2 font-mono tabular-nums">{formatPrice(ord.totalCents, ord.currency)}</td>
                      <td className="py-2 capitalize">{ord.status}</td>
                      <td className="py-2 font-mono text-[11px] text-[#717171]">{ord.ticketIds.join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#EAEAEA] rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#111111]">Refund Ledger ({refunds.length})</h3>
              {refunds.length === 0 ? (
                <p className="text-xs text-[#717171]">No refunds recorded.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {refunds.map((ref) => (
                    <div key={ref.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold">{ref.ticketId}</p>
                        <p className="text-[#717171]">{ref.reason}</p>
                      </div>
                      <span className="font-mono font-semibold">{formatPrice(ref.amountCents, ref.currency)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#EAEAEA] rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#111111]">Registered Accounts ({customers.length})</h3>
              <div className="divide-y divide-slate-100 text-xs max-h-72 overflow-y-auto">
                {customers.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#111111]">{c.fullName}</p>
                      <p className="text-[#717171]">{c.email} · {c.country}</p>
                    </div>
                    <span className="uppercase font-mono text-[11px] px-2 py-0.5 bg-slate-100 rounded">{c.role}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: DAILY DISCOVERY QUEUE */}
      {activeTab === 'discovery' && (
        <div className="bg-white border border-[#EAEAEA] rounded-xl overflow-hidden">
          <div className="p-5 border-b border-[#EAEAEA] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold">Daily Discovery Approval Queue</h3>
              <p className="text-xs text-[#717171] mt-1">
                VIP Approval Certificates, ambiguous listings, and material schedule changes require administrator review.
              </p>
            </div>
            <button onClick={loadDiscoveryQueue} className="text-xs font-semibold text-[#315EFB]">Refresh</button>
          </div>
          {discoveryLoading ? (
            <p className="p-6 text-sm text-[#717171]">Loading discoveries…</p>
          ) : discoveryEvents.length === 0 ? (
            <p className="p-6 text-sm text-[#717171]">No discoveries awaiting approval (or Supabase discovery table is empty).</p>
          ) : (
            <div className="divide-y divide-[#EAEAEA]">
              {discoveryEvents.map((event) => (
                <div key={event.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-[#315EFB]">
                      {event.category} · {event.change_type?.replaceAll('_', ' ')}
                    </div>
                    <h4 className="text-sm font-bold">{event.event_name}</h4>
                    <p className="text-xs text-[#717171]">{[event.city, event.country, event.venue].filter(Boolean).join(' · ')}</p>
                    <p className="text-xs text-[#717171]">{event.starts_at || 'Date not verified'} · {event.ticket_status || 'Ticket status not verified'}</p>
                    <a className="text-xs text-[#315EFB] underline" href={event.official_url} target="_blank" rel="noreferrer">Open official source</a>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button onClick={() => reviewDiscovery(event.id, 'rejected')} className="px-3 py-2 text-xs font-semibold border border-[#EAEAEA] rounded-lg">Reject</button>
                    <button onClick={() => reviewDiscovery(event.id, 'published')} className="px-3 py-2 text-xs font-semibold bg-[#315EFB] text-white rounded-lg">Approve</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 8: FEE CONFIGURATION */}
      {activeTab === 'fees' && (
        <div className="bg-white border border-[#EAEAEA] rounded-xl p-6 shadow-xs max-w-xl space-y-6">
          <div>
            <h3 className="text-base font-bold text-[#111111]">Platform Monetization & Commission</h3>
            <p className="text-xs text-[#717171]">Adjust service fees applied server-side when reservations are created.</p>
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
            </div>
            <div>
              <label className="font-semibold text-[#111111] block mb-1">Fixed Service Fee per Ticket (cents)</label>
              <input
                type="number"
                value={feeFixed}
                onChange={(e) => setFeeFixed(e.target.value)}
                className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg font-mono"
              />
            </div>
            <button type="submit" className="py-2.5 px-5 bg-[#111111] hover:bg-black text-white font-semibold rounded-xl transition-colors">
              Update Fee Structure
            </button>
          </form>
        </div>
      )}

      {/* TAB 9: AUDIT LOGS */}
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
                  <th className="py-2.5 font-semibold">Actor</th>
                  <th className="py-2.5 font-semibold">Action</th>
                  <th className="py-2.5 font-semibold">Entity</th>
                  <th className="py-2.5 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2 text-[#717171] whitespace-nowrap">{formatDateTime(log.timestamp)}</td>
                    <td className="py-2 text-[#717171]">{log.userId || 'system'}</td>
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
