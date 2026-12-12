import React, { useEffect, useState } from 'react';
import {
  X,
  Lock,
  Clock,
  AlertCircle,
  CheckCircle2,
  Copy,
  CreditCard,
  Wallet,
  Bitcoin,
  RefreshCw,
  Tag,
} from 'lucide-react';
import { ReservationHold, Order, DigitalTicket, PaymentMethodId } from '../types';
import { formatPrice } from '../lib/formatters';
import { api } from '../lib/api';

interface CheckoutModalProps {
  reservation: ReservationHold;
  defaultName?: string;
  defaultEmail?: string;
  onClose: () => void;
  onPendingPayment: () => void;
  onSuccess: (order: Order, tickets: DigitalTicket[]) => void;
}

interface PublicMethodInfo {
  method: PaymentMethodId;
  label: string;
  group: 'Wallet' | 'Transfer' | 'Crypto';
  enabled: boolean;
  configured: boolean;
  instructions: string;
  handle: string;
  unavailableReason?: string;
}

const FALLBACK_METHODS: PublicMethodInfo[] = [
  { method: 'bitcoin', label: 'Bitcoin (BTC)', group: 'Crypto', enabled: true, configured: true, instructions: '', handle: '1PVuR8mbkTpJXuGoVZGnZJNxdWKh1j7Anm' },
  { method: 'paypal', label: 'PayPal', group: 'Wallet', enabled: true, configured: false, instructions: '', handle: '' },
  { method: 'cash_app', label: 'Cash App', group: 'Transfer', enabled: true, configured: false, instructions: '', handle: '' },
  { method: 'zelle', label: 'Zelle', group: 'Transfer', enabled: true, configured: false, instructions: '', handle: '' },
  { method: 'venmo', label: 'Venmo', group: 'Transfer', enabled: true, configured: false, instructions: '', handle: '' },
  { method: 'chime', label: 'Chime', group: 'Transfer', enabled: true, configured: false, instructions: '', handle: '' },
  { method: 'apple_pay', label: 'Apple Pay', group: 'Wallet', enabled: false, configured: false, instructions: '', handle: '', unavailableReason: 'Apple Pay merchant processing is temporarily unavailable until Stripe Apple Pay credentials are configured.' },
];

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  reservation: initialReservation,
  defaultName = '',
  defaultEmail = '',
  onClose,
  onPendingPayment,
  onSuccess,
}) => {
  const [reservation, setReservation] = useState<ReservationHold>(initialReservation);
  const [holdExpiresAt, setHoldExpiresAt] = useState(initialReservation.expiresAt);
  const [secondsRemaining, setSecondsRemaining] = useState(
    Math.max(0, Math.floor((new Date(initialReservation.expiresAt).getTime() - Date.now()) / 1000))
  );
  const [billingName, setBillingName] = useState(defaultName);
  const [billingEmail, setBillingEmail] = useState(defaultEmail);
  const [methods, setMethods] = useState<PublicMethodInfo[]>(FALLBACK_METHODS);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>('bitcoin');

  // Promo code state
  const [promoInput, setPromoInput] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoNotice, setPromoNotice] = useState<string | null>(null);

  // Bitcoin quote & submission state
  const [btcQuote, setBtcQuote] = useState<{
    currency: string;
    fiatAmount: number;
    btcAmount: number;
    fiatPerBtc: number;
    source: string;
    walletAddress: string;
    quotedAt: string;
    validForMinutes: number;
  } | null>(null);
  const [btcQuoteLoading, setBtcQuoteLoading] = useState(false);
  const [btcQuoteError, setBtcQuoteError] = useState<string | null>(null);
  const [btcTxId, setBtcTxId] = useState('');
  const [btcSubmission, setBtcSubmission] = useState<any>(null);
  const [btcChainCheck, setBtcChainCheck] = useState<any>(null);

  // Manual payment request state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [paymentRequest, setPaymentRequest] = useState<any>(null);
  const [paymentReference, setPaymentReference] = useState('');
  const [isSubmittingReference, setIsSubmittingReference] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    api.getPublicPaymentMethods()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setMethods(list);
        }
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setSecondsRemaining(Math.max(0, Math.floor((new Date(holdExpiresAt).getTime() - Date.now()) / 1000)));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [holdExpiresAt]);

  const loadBitcoinQuote = async () => {
    setBtcQuoteLoading(true);
    setBtcQuoteError(null);
    try {
      const q = await api.getBitcoinQuote(reservation.id);
      setBtcQuote(q);
    } catch (err: any) {
      setBtcQuoteError(err.message || 'Live Bitcoin rate unavailable.');
    } finally {
      setBtcQuoteLoading(false);
    }
  };

  useEffect(() => {
    if (paymentMethod === 'bitcoin' && !btcSubmission && !paymentRequest) {
      loadBitcoinQuote();
    }
  }, [paymentMethod, reservation.totalCents]);

  useEffect(() => {
    if (!paymentRequest?.id || !billingEmail) return;
    const refresh = async () => {
      try {
        const result = await api.getPaymentRequest(paymentRequest.id, billingEmail);
        setPaymentRequest(result.request);
        if (result.request.status === 'approved' && result.order && result.tickets) {
          onSuccess(result.order, result.tickets);
        }
      } catch (error) {
        console.error('Payment request status refresh failed:', error);
      }
    };
    const timer = window.setInterval(refresh, 10000);
    return () => window.clearInterval(timer);
  }, [paymentRequest?.id, billingEmail, onSuccess]);

  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = secondsRemaining % 60;
  const timeFormatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const selectedMethodInfo = methods.find((m) => m.method === paymentMethod);

  const handleApplyPromo = async () => {
    if (!promoInput.trim()) return;
    setPromoLoading(true);
    setErrorMessage(null);
    setPromoNotice(null);
    try {
      const updated = await api.applyPromoToReservation(reservation.id, promoInput.trim());
      setReservation(updated);
      setPromoNotice(`Promo code ${updated.promoCode} applied (-${formatPrice(updated.discountCents || 0, updated.currency)}).`);
      if (paymentMethod === 'bitcoin') {
        await loadBitcoinQuote();
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not apply promo code.');
    } finally {
      setPromoLoading(false);
    }
  };

  const handleSubmitBitcoin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (secondsRemaining <= 0) {
      setErrorMessage('Your reservation has expired. Please select tickets again.');
      return;
    }
    if (billingName.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billingEmail.trim())) {
      setErrorMessage('Enter your full name and a valid email address.');
      return;
    }
    const cleanTx = btcTxId.trim();
    if (!/^[a-fA-F0-9]{64}$/.test(cleanTx)) {
      setErrorMessage('Enter a valid 64-character hexadecimal Bitcoin transaction ID (txID).');
      return;
    }
    if (!btcQuote) {
      setErrorMessage('Refresh the live Bitcoin quote before submitting.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await api.submitBitcoinPayment({
        reservationId: reservation.id,
        billingName: billingName.trim(),
        billingEmail: billingEmail.trim(),
        transactionId: cleanTx,
        quotedBtcAmount: btcQuote.btcAmount,
        quotedAt: btcQuote.quotedAt,
      });
      setBtcSubmission(result.payment);
      setBtcChainCheck(result.chainCheck || null);
      const extendedExpiry = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      setHoldExpiresAt(extendedExpiry);
      setSecondsRemaining(7200);
      onPendingPayment();
    } catch (error: any) {
      setErrorMessage(error.message || 'Could not record Bitcoin transaction.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (paymentMethod === 'bitcoin') {
      return handleSubmitBitcoin(event);
    }
    if (paymentMethod === 'apple_pay' && !selectedMethodInfo?.configured) {
      setErrorMessage(selectedMethodInfo?.unavailableReason || 'Apple Pay is currently unavailable.');
      return;
    }
    if (secondsRemaining <= 0) {
      setErrorMessage('Your reservation has expired. Please select tickets again.');
      return;
    }
    if (billingName.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billingEmail.trim())) {
      setErrorMessage('Enter your full name and a valid email address.');
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await api.createPaymentRequest({
        reservationId: reservation.id,
        billingName: billingName.trim(),
        billingEmail: billingEmail.trim(),
        paymentMethod: paymentMethod as Exclude<PaymentMethodId, 'bitcoin'>,
      });
      setPaymentRequest(result.request);
      const extendedExpiry = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      setHoldExpiresAt(extendedExpiry);
      setSecondsRemaining(7200);
      onPendingPayment();
    } catch (error: any) {
      setErrorMessage(error.message || 'Could not submit your payment request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitReference = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!paymentRequest?.id || paymentReference.trim().length < 4) return;
    setIsSubmittingReference(true);
    setErrorMessage(null);
    try {
      const result = await api.submitPaymentProof(paymentRequest.id, billingEmail, paymentReference.trim());
      setPaymentRequest((current: any) => ({ ...current, ...result.request }));
      setPaymentReference('');
    } catch (error: any) {
      setErrorMessage(error.message || 'Could not submit the transfer reference.');
    } finally {
      setIsSubmittingReference(false);
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setErrorMessage('Unable to copy to clipboard on this device.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full border border-[#EAEAEA] shadow-2xl overflow-hidden my-8">
        <div className="px-6 py-4 border-b border-[#EAEAEA] flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#315EFB]" />
            <h2 className="text-base font-bold text-[#111111]">Secure Checkout</h2>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#717171] bg-white px-2.5 py-1 rounded-md border border-[#EAEAEA]">
            <Clock className="w-3.5 h-3.5 text-amber-500" />
            <span>Reservation Hold</span>
            <span className="font-mono font-semibold text-[#111111] tabular-nums">{timeFormatted}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close checkout" className="text-[#717171] hover:text-[#111111] p-1 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Order summary */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#717171]">Order summary</h3>
            <div className="bg-slate-50 rounded-xl p-4 space-y-2.5 border border-slate-100 text-xs">
              {reservation.items.map((item, index) => (
                <div key={index} className="flex items-center justify-between gap-3">
                  <div>
                    <span className="font-semibold text-[#111111]">{item.ticketTypeName}</span>
                    <span className="text-[#717171] ml-1.5 font-mono">× {item.quantity}</span>
                    {item.seatInfo && <p className="text-[11px] text-[#717171]">{item.seatInfo}</p>}
                  </div>
                  <span className="font-mono font-semibold text-[#111111] tabular-nums">
                    {formatPrice(item.unitPriceCents * item.quantity, reservation.currency)}
                  </span>
                </div>
              ))}
              <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between text-[#717171]">
                <span>Tickets subtotal</span>
                <span className="font-mono tabular-nums">{formatPrice(reservation.subtotalCents, reservation.currency)}</span>
              </div>
              <div className="flex items-center justify-between text-[#717171]">
                <span>Service fee</span>
                <span className="font-mono tabular-nums">{formatPrice(reservation.serviceFeeCents, reservation.currency)}</span>
              </div>
              {reservation.discountCents ? (
                <div className="flex items-center justify-between text-emerald-700 font-semibold">
                  <span>Promo ({reservation.promoCode})</span>
                  <span className="font-mono tabular-nums">-{formatPrice(reservation.discountCents, reservation.currency)}</span>
                </div>
              ) : null}
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-bold text-[#111111]">
                <span>Total due</span>
                <span className="font-mono text-base text-[#315EFB] tabular-nums">{formatPrice(reservation.totalCents, reservation.currency)}</span>
              </div>
            </div>

            {!paymentRequest && !btcSubmission && (
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Tag className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#717171]" />
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder="Promo code (e.g. ALLACCESS10)"
                    className="w-full text-xs pl-8 pr-3 py-2 border border-[#EAEAEA] rounded-lg uppercase font-mono focus:outline-hidden focus:border-[#315EFB]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyPromo}
                  disabled={promoLoading || !promoInput.trim()}
                  className="px-3.5 py-2 text-xs font-semibold border border-[#EAEAEA] rounded-lg hover:bg-slate-50 disabled:opacity-40"
                >
                  {promoLoading ? 'Applying…' : 'Apply'}
                </button>
              </div>
            )}
            {promoNotice && <p className="text-[11px] font-semibold text-emerald-700">{promoNotice}</p>}
          </section>

          {!paymentRequest && !btcSubmission ? (
            <form onSubmit={handleRequestPayment} className="space-y-5">
              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#717171]">Ticket holder details</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="text-[11px] font-medium text-[#717171]">
                    Full name
                    <input
                      type="text"
                      required
                      autoComplete="name"
                      value={billingName}
                      onChange={(event) => setBillingName(event.target.value)}
                      className="mt-1 w-full text-sm px-3 py-2 border border-[#EAEAEA] rounded-lg text-[#111111] focus:outline-hidden focus:border-[#315EFB]"
                      placeholder="Your full name"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[#717171]">
                    Email for your tickets
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={billingEmail}
                      onChange={(event) => setBillingEmail(event.target.value)}
                      className="mt-1 w-full text-sm px-3 py-2 border border-[#EAEAEA] rounded-lg text-[#111111] focus:outline-hidden focus:border-[#315EFB]"
                      placeholder="you@example.com"
                    />
                  </label>
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#717171]">Choose payment method</h3>
                  <span className="text-[10px] text-[#717171]">Verified settlement required before pass issuance</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {methods.map((method) => {
                    const isDisabled = !method.enabled || (method.method === 'apple_pay' && !method.configured);
                    return (
                      <button
                        key={method.method}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          setPaymentMethod(method.method);
                          setErrorMessage(null);
                        }}
                        className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                          isDisabled
                            ? 'border-[#EAEAEA] bg-slate-50 opacity-60 cursor-not-allowed'
                            : paymentMethod === method.method
                              ? 'border-[#315EFB] bg-blue-50 ring-1 ring-[#315EFB]'
                              : 'border-[#EAEAEA] hover:border-slate-300'
                        }`}
                      >
                        <span
                          className={`flex h-9 w-9 items-center justify-center rounded-lg shrink-0 ${
                            paymentMethod === method.method ? 'bg-white text-[#315EFB]' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {method.method === 'bitcoin' ? (
                            <Bitcoin className="w-4 h-4" />
                          ) : method.group === 'Wallet' ? (
                            <Wallet className="w-4 h-4" />
                          ) : (
                            <CreditCard className="w-4 h-4" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-[#111111]">{method.label}</span>
                          <span className="block text-[11px] text-[#717171] truncate">
                            {method.method === 'bitcoin'
                              ? 'Direct wallet + txID check'
                              : method.method === 'apple_pay' && !method.configured
                                ? 'Unavailable until Stripe Apple Pay setup'
                                : !method.enabled
                                  ? 'Temporarily disabled'
                                  : method.configured
                                    ? 'Instructions ready'
                                    : 'Request official details'}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {paymentMethod === 'bitcoin' ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#111111]">Send Exact Bitcoin (BTC) Amount</p>
                      <p className="text-[#717171]">Network transfers are checked on-chain and reviewed by an administrator before tickets are issued.</p>
                    </div>
                    <button
                      type="button"
                      onClick={loadBitcoinQuote}
                      disabled={btcQuoteLoading}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-[#EAEAEA] rounded-lg font-semibold text-[#315EFB] shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${btcQuoteLoading ? 'animate-spin' : ''}`} />
                      <span>Refresh Quote</span>
                    </button>
                  </div>

                  {btcQuoteError && (
                    <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700">{btcQuoteError}</div>
                  )}

                  {btcQuote && (
                    <div className="space-y-3">
                      <div className="bg-white border border-[#EAEAEA] rounded-lg p-3 space-y-1">
                        <span className="text-[10px] uppercase tracking-wider font-semibold text-[#717171] block">
                          Official AllTickets Bitcoin Address
                        </span>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-[#111111] break-all">{btcQuote.walletAddress}</span>
                          <button
                            type="button"
                            onClick={() => copyText('btc-addr', btcQuote.walletAddress)}
                            className="inline-flex items-center gap-1 text-[#315EFB] font-semibold shrink-0"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{copiedKey === 'btc-addr' ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="bg-white border border-[#EAEAEA] rounded-lg p-3">
                          <span className="text-[10px] uppercase tracking-wider font-semibold text-[#717171] block">Exact BTC Amount</span>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <span className="font-mono text-sm font-bold text-[#111111] tabular-nums">
                              {btcQuote.btcAmount.toFixed(8)} BTC
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText('btc-amt', btcQuote.btcAmount.toFixed(8))}
                              className="inline-flex items-center gap-1 text-[#315EFB] font-semibold"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{copiedKey === 'btc-amt' ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        </div>
                        <div className="bg-white border border-[#EAEAEA] rounded-lg p-3">
                          <span className="text-[10px] uppercase tracking-wider font-semibold text-[#717171] block">Live FX Rate ({btcQuote.source})</span>
                          <p className="font-mono text-sm font-semibold text-[#111111] mt-0.5 tabular-nums">
                            1 BTC = {btcQuote.fiatPerBtc.toLocaleString()} {btcQuote.currency}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  <label className="block font-semibold text-[#111111]">
                    Bitcoin Transaction ID (64-character hex txID)
                    <input
                      type="text"
                      required
                      minLength={64}
                      maxLength={64}
                      value={btcTxId}
                      onChange={(e) => setBtcTxId(e.target.value)}
                      placeholder="Paste your 64-character Bitcoin txID after broadcasting"
                      className="mt-1 w-full rounded-lg border border-[#EAEAEA] bg-white px-3 py-2 font-mono text-xs font-normal focus:outline-hidden focus:border-[#315EFB]"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={isSubmitting || secondsRemaining <= 0 || !btcQuote}
                    className="w-full py-3 px-4 bg-[#315EFB] hover:bg-[#254bd6] text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
                  >
                    {isSubmitting ? 'Verifying & Submitting txID…' : 'Submit Bitcoin Transaction ID'}
                  </button>
                </div>
              ) : (
                <>
                  {selectedMethodInfo?.configured && selectedMethodInfo.instructions ? (
                    <div className="rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-xs text-slate-800 space-y-1">
                      <p className="font-bold text-[#111111]">Official {selectedMethodInfo.label} Instructions Configured</p>
                      <p className="whitespace-pre-wrap">{selectedMethodInfo.instructions}</p>
                      <p className="text-[11px] text-[#717171]">
                        Submit your request below to lock this hold and record your transfer reference for verification.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                      Receiving details for {selectedMethodInfo?.label} are verified on a per-request basis. Submit a request to receive official instructions.{' '}
                      <strong>Do not send money until AllTickets provides verified payment details.</strong> Your tickets are issued only after funds are verified.
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={isSubmitting || secondsRemaining <= 0 || (paymentMethod === 'apple_pay' && !selectedMethodInfo?.configured)}
                    className="w-full py-3 px-4 bg-[#315EFB] hover:bg-[#254bd6] text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isSubmitting ? 'Submitting request…' : `Continue with ${selectedMethodInfo?.label || paymentMethod}`}
                  </button>
                </>
              )}
            </form>
          ) : btcSubmission ? (
            <section className="space-y-4 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
                <div className="flex items-center gap-2 text-emerald-800">
                  <CheckCircle2 className="w-5 h-5" />
                  <strong className="text-sm">Bitcoin Transaction Submitted for Verification</strong>
                </div>
                <p className="text-emerald-900">
                  Quoted amount: <strong className="font-mono">{Number(btcSubmission.btc_amount).toFixed(8)} BTC</strong> to{' '}
                  <span className="font-mono">{btcSubmission.wallet_address}</span>
                </p>
                <div className="flex items-center justify-between gap-2 bg-white border border-emerald-100 rounded-lg p-2.5">
                  <span className="font-mono text-[11px] break-all text-[#111111]">{btcSubmission.transaction_id}</span>
                  <button
                    type="button"
                    onClick={() => copyText('btc-sub-id', btcSubmission.transaction_id)}
                    className="inline-flex items-center gap-1 text-[#315EFB] font-semibold shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedKey === 'btc-sub-id' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {btcChainCheck && (
                <div className="rounded-xl border border-[#EAEAEA] bg-slate-50 p-3.5 space-y-1 text-slate-700">
                  <p className="font-semibold text-[#111111]">Initial Blockchain Check ({btcChainCheck.explorer})</p>
                  <p>{btcChainCheck.note}</p>
                </div>
              )}

              <p className="text-slate-600">
                Your tickets remain reserved while an administrator verifies payment settlement. Track status anytime in <strong>My Tickets → Order & Request Lookup</strong> using <strong>{billingEmail}</strong> and your txID or request ID.
              </p>
              <button type="button" onClick={onClose} className="w-full py-2.5 bg-[#111111] text-white font-semibold rounded-xl">
                Done
              </button>
            </section>
          ) : (
            <section className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
                <div className="flex items-center gap-2 text-emerald-800">
                  <CheckCircle2 className="w-5 h-5" />
                  <strong className="text-sm">Payment request received</strong>
                </div>
                <p className="text-xs text-emerald-900">
                  Selected method: {methods.find((m) => m.method === paymentRequest.payment_method)?.label || paymentRequest.payment_method}. Status:{' '}
                  <strong className="uppercase">{String(paymentRequest.status).replaceAll('_', ' ')}</strong>.
                </p>
                <div className="flex items-center gap-2 rounded-lg bg-white border border-emerald-100 p-2">
                  <span className="min-w-0 flex-1 break-all font-mono text-[11px] text-slate-700">{paymentRequest.id}</span>
                  <button type="button" onClick={() => copyText('req-id', paymentRequest.id)} className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-[#315EFB]">
                    <Copy className="w-3.5 h-3.5" />
                    {copiedKey === 'req-id' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              {paymentRequest.status === 'pending_instructions' && (
                <p className="text-sm text-slate-600">
                  Your request is waiting for official receiving instructions. Please do not transfer funds yet. This window refreshes automatically, or you can track it later in My Tickets.
                </p>
              )}
              {paymentRequest.status === 'awaiting_payment' && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm whitespace-pre-wrap text-slate-800">
                    {paymentRequest.admin_note}
                  </div>
                  <form onSubmit={handleSubmitReference} className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Transfer reference / transaction ID
                      <input
                        value={paymentReference}
                        onChange={(event) => setPaymentReference(event.target.value)}
                        minLength={4}
                        required
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        placeholder="Enter the reference shown by your payment provider"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={isSubmittingReference}
                      className="w-full rounded-xl bg-[#315EFB] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {isSubmittingReference ? 'Submitting…' : 'I have sent the payment'}
                    </button>
                  </form>
                </div>
              )}
              {paymentRequest.status === 'payment_submitted' && (
                <p className="text-sm text-slate-600">
                  Your transfer reference is submitted and awaiting verification. Tickets will be issued after approval.
                </p>
              )}
              {paymentRequest.status === 'rejected' && (
                <p className="text-sm text-red-700">
                  This payment request was rejected{paymentRequest.admin_note ? `: ${paymentRequest.admin_note}` : '.'}
                </p>
              )}
              {paymentRequest.status === 'approved' && (
                <p className="text-sm text-emerald-700">Payment verified. Your tickets are being added to your wallet.</p>
              )}
            </section>
          )}

          {errorMessage && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
          <p className="text-[10px] leading-4 text-center text-[#717171]">
            Target delivery is within one hour after payment verification and confirmed availability. This is an operational target, not a guarantee prior to verification.
          </p>
        </div>
      </div>
    </div>
  );
};
