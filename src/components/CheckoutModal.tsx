import React, { useEffect, useState } from 'react';
import { X, Lock, Clock, AlertCircle, CheckCircle2, Copy, CreditCard, Wallet } from 'lucide-react';
import { ReservationHold, Order, DigitalTicket } from '../types';
import { formatPrice } from '../lib/formatters';
import { api } from '../lib/api';

interface CheckoutModalProps {
  reservation: ReservationHold;
  onClose: () => void;
  onPendingPayment: () => void;
  onSuccess: (order: Order, tickets: DigitalTicket[]) => void;
}

const paymentMethods = [
  { id: 'cash_app', name: 'Cash App', detail: 'Manual transfer', group: 'Transfer' },
  { id: 'paypal', name: 'PayPal', detail: 'Payment request', group: 'Wallet' },
  { id: 'zelle', name: 'Zelle', detail: 'Manual transfer', group: 'Transfer' },
  { id: 'venmo', name: 'Venmo', detail: 'Manual transfer', group: 'Transfer' },
  { id: 'chime', name: 'Chime', detail: 'Manual transfer', group: 'Transfer' },
  { id: 'apple_pay', name: 'Apple Pay', detail: 'Wallet payment', group: 'Wallet' },
] as const;

type PaymentMethod = typeof paymentMethods[number]['id'];

export const CheckoutModal: React.FC<CheckoutModalProps> = ({ reservation, onClose, onPendingPayment, onSuccess }) => {
  const [holdExpiresAt, setHoldExpiresAt] = useState(reservation.expiresAt);
  const [secondsRemaining, setSecondsRemaining] = useState(Math.max(0, Math.floor((new Date(reservation.expiresAt).getTime() - Date.now()) / 1000)));
  const [billingName, setBillingName] = useState('');
  const [billingEmail, setBillingEmail] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('paypal');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [paymentRequest, setPaymentRequest] = useState<any>(null);
  const [paymentReference, setPaymentReference] = useState('');
  const [isSubmittingReference, setIsSubmittingReference] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setSecondsRemaining(Math.max(0, Math.floor((new Date(holdExpiresAt).getTime() - Date.now()) / 1000)));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [holdExpiresAt]);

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

  const handleRequestPayment = async (event: React.FormEvent) => {
    event.preventDefault();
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
        paymentMethod,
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

  const copyReference = async () => {
    if (!paymentRequest?.id) return;
    try {
      await navigator.clipboard.writeText(paymentRequest.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMessage('Unable to copy the reference on this device.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-xl w-full border border-[#EAEAEA] shadow-2xl overflow-hidden my-8">
        <div className="px-6 py-4 border-b border-[#EAEAEA] flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#315EFB]" />
            <h2 className="text-base font-bold text-[#111111]">Secure Checkout</h2>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#717171] bg-white px-2.5 py-1 rounded-md border border-[#EAEAEA]">
            <Clock className="w-3.5 h-3.5 text-amber-500" />
            <span>Reservation</span>
            <span className="font-mono font-semibold text-[#111111] tabular-nums">{timeFormatted}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close checkout" className="text-[#717171] hover:text-[#111111] p-1 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#717171]">Order summary</h3>
            <div className="bg-slate-50 rounded-xl p-4 space-y-3 border border-slate-100 text-xs">
              {reservation.items.map((item, index) => (
                <div key={index} className="flex items-center justify-between gap-3">
                  <div>
                    <span className="font-semibold text-[#111111]">{item.ticketTypeName}</span>
                    <span className="text-[#717171] ml-1.5 font-mono">× {item.quantity}</span>
                    {item.seatInfo && <p className="text-[11px] text-[#717171]">{item.seatInfo}</p>}
                  </div>
                  <span className="font-mono font-semibold text-[#111111]">{formatPrice(item.unitPriceCents * item.quantity, reservation.currency)}</span>
                </div>
              ))}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-[#717171]">
                <span>Tickets</span><span>{formatPrice(reservation.subtotalCents, reservation.currency)}</span>
              </div>
              <div className="flex items-center justify-between text-[#717171]">
                <span>Service fee</span><span>{formatPrice(reservation.serviceFeeCents, reservation.currency)}</span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-bold text-[#111111]">
                <span>Total due</span><span className="font-mono text-base text-[#315EFB]">{formatPrice(reservation.totalCents, reservation.currency)}</span>
              </div>
            </div>
          </section>

          {!paymentRequest ? (
            <form onSubmit={handleRequestPayment} className="space-y-6">
              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#717171]">Ticket holder details</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="text-[11px] font-medium text-[#717171]">Full name
                    <input type="text" required autoComplete="name" value={billingName} onChange={event => setBillingName(event.target.value)} className="mt-1 w-full text-sm px-3 py-2.5 border border-[#EAEAEA] rounded-lg focus:outline-none focus:border-[#315EFB]" placeholder="Your full name" />
                  </label>
                  <label className="text-[11px] font-medium text-[#717171]">Email for your tickets
                    <input type="email" required autoComplete="email" value={billingEmail} onChange={event => setBillingEmail(event.target.value)} className="mt-1 w-full text-sm px-3 py-2.5 border border-[#EAEAEA] rounded-lg focus:outline-none focus:border-[#315EFB]" placeholder="you@example.com" />
                  </label>
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#717171]">Choose a payment method</h3>
                  <span className="text-[10px] text-[#717171]">Payment request</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {paymentMethods.map(method => (
                    <button key={method.id} type="button" onClick={() => setPaymentMethod(method.id)} className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${paymentMethod === method.id ? 'border-[#315EFB] bg-blue-50 ring-1 ring-[#315EFB]' : 'border-[#EAEAEA] hover:border-slate-300'}`}>
                      <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${paymentMethod === method.id ? 'bg-white text-[#315EFB]' : 'bg-slate-100 text-slate-600'}`}>
                        {method.group === 'Wallet' ? <Wallet className="w-4 h-4" /> : <CreditCard className="w-4 h-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-[#111111]">{method.name}</span>
                        <span className="block text-[11px] text-[#717171]">{method.detail}</span>
                      </span>
                      <span className={`h-4 w-4 rounded-full border flex items-center justify-center ${paymentMethod === method.id ? 'border-[#315EFB]' : 'border-slate-300'}`}>
                        {paymentMethod === method.id && <span className="h-2 w-2 rounded-full bg-[#315EFB]" />}
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                Payment receiving details and live wallet processing are not configured yet. Submit a request to receive the official instructions. <strong>Do not send money until AllTickets provides verified payment details.</strong> Your tickets are issued only after payment is verified.
              </div>
              <button type="submit" disabled={isSubmitting || secondsRemaining <= 0} className="w-full py-3 px-4 bg-[#315EFB] hover:bg-[#254bd6] text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {isSubmitting ? 'Submitting request…' : 'Request payment instructions'}
              </button>
            </form>
          ) : (
            <section className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
                <div className="flex items-center gap-2 text-emerald-800"><CheckCircle2 className="w-5 h-5" /><strong className="text-sm">Payment request received</strong></div>
                <p className="text-xs text-emerald-900">Selected method: {paymentMethods.find(method => method.id === paymentRequest.payment_method)?.name || paymentRequest.payment_method}. Status: {String(paymentRequest.status).replaceAll('_', ' ')}.</p>
                <div className="flex items-center gap-2 rounded-lg bg-white border border-emerald-100 p-2">
                  <span className="min-w-0 flex-1 break-all font-mono text-[11px] text-slate-700">{paymentRequest.id}</span>
                  <button type="button" onClick={copyReference} className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-[#315EFB]"><Copy className="w-3.5 h-3.5" />{copied ? 'Copied' : 'Copy'}</button>
                </div>
              </div>
              {paymentRequest.status === 'pending_instructions' && (
                <p className="text-sm text-slate-600">Your request is waiting for the official receiving instructions. Please do not transfer funds yet. This window will refresh the request status automatically.</p>
              )}
              {paymentRequest.status === 'awaiting_payment' && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm whitespace-pre-wrap text-slate-800">{paymentRequest.admin_note}</div>
                  <form onSubmit={handleSubmitReference} className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">Transfer reference / transaction ID
                      <input value={paymentReference} onChange={event => setPaymentReference(event.target.value)} minLength={4} required className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" placeholder="Enter the reference shown by your payment provider" />
                    </label>
                    <button type="submit" disabled={isSubmittingReference} className="w-full rounded-xl bg-[#315EFB] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{isSubmittingReference ? 'Submitting…' : 'I have sent the payment'}</button>
                  </form>
                </div>
              )}
              {paymentRequest.status === 'payment_submitted' && <p className="text-sm text-slate-600">Your transfer reference is submitted and awaiting verification. Tickets will be issued after approval.</p>}
              {paymentRequest.status === 'rejected' && <p className="text-sm text-red-700">The payment request was rejected. Contact AllTickets support before making another transfer.</p>}
              {paymentRequest.status === 'approved' && <p className="text-sm text-emerald-700">Payment verified. Your tickets are being added to your wallet.</p>}
            </section>
          )}

          {errorMessage && <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700"><AlertCircle className="w-4 h-4 shrink-0" /><span>{errorMessage}</span></div>}
          <p className="text-[10px] leading-4 text-center text-[#717171]">Target ticket delivery is within one hour after payment verification and confirmed ticket availability. This is a target, not a guarantee.</p>
        </div>
      </div>
    </div>
  );
};
