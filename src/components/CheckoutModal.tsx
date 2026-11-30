import React, { useState, useEffect } from 'react';
import { X, Lock, Clock, CreditCard, ShieldCheck, Tag, AlertCircle } from 'lucide-react';
import { ReservationHold, Order, DigitalTicket } from '../types';
import { formatPrice } from '../lib/formatters';
import { api } from '../lib/api';

interface CheckoutModalProps {
  reservation: ReservationHold;
  onClose: () => void;
  onSuccess: (order: Order, tickets: DigitalTicket[]) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  reservation,
  onClose,
  onSuccess,
}) => {
  const [secondsRemaining, setSecondsRemaining] = useState<number>(600);
  const [billingName, setBillingName] = useState('Alexander Wright');
  const [billingEmail, setBillingEmail] = useState('customer@alltickets.store');
  const [cardNumber, setCardNumber] = useState('4242 •••• •••• 4242');
  const [cardExpiry, setCardExpiry] = useState('12/28');
  const [cardCvc, setCardCvc] = useState('890');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; discountPercentage: number } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // 10-minute hold countdown timer
  useEffect(() => {
    const expiresTimestamp = new Date(reservation.expiresAt).getTime();
    const updateCountdown = () => {
      const diff = Math.max(0, Math.floor((expiresTimestamp - Date.now()) / 1000));
      setSecondsRemaining(diff);
      if (diff === 0) {
        setErrorMessage('Your 10-minute ticket reservation has expired. Please select your tickets again.');
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [reservation.expiresAt]);

  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = secondsRemaining % 60;
  const timeFormatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const discountCents = appliedPromo
    ? Math.round((reservation.subtotalCents * appliedPromo.discountPercentage) / 100)
    : 0;

  const finalTotalCents = Math.max(0, reservation.subtotalCents + reservation.serviceFeeCents - discountCents);

  const handleApplyPromo = async () => {
    if (!promoInput.trim()) return;
    setPromoError(null);
    try {
      const res = await api.verifyPromoCode(promoInput.trim());
      setAppliedPromo(res);
      setPromoInput('');
    } catch (err: any) {
      setPromoError(err.message || 'Invalid promotional code');
    }
  };

  const handleCompleteOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (secondsRemaining <= 0) {
      setErrorMessage('Hold expired. Please re-select tickets.');
      return;
    }
    if (!billingName.trim() || !billingEmail.trim()) {
      setErrorMessage('Please fill out all billing details.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      // 1. Create server-side payment intent
      const intent = await api.createPaymentIntent({
        reservationId: reservation.id,
        billingEmail: billingEmail.trim(),
        promoCode: appliedPromo?.code,
      });

      // 2. Authorize and issue tickets with verified payment intent ID
      const res = await api.checkout({
        reservationId: reservation.id,
        billingName: billingName.trim(),
        billingEmail: billingEmail.trim(),
        promoCode: appliedPromo?.code,
        paymentIntentId: intent.paymentIntentId,
      });

      onSuccess(res.order, res.tickets);
    } catch (err: any) {
      setErrorMessage(err.message || 'Payment processing failed. Please try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-xl w-full border border-[#EAEAEA] shadow-2xl overflow-hidden my-8">
        
        {/* Header with Hold Countdown Banner */}
        <div className="px-6 py-4 border-b border-[#EAEAEA] flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#315EFB]" />
            <h2 className="text-base font-bold text-[#111111]">Secure Checkout</h2>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium text-[#717171] bg-white px-2.5 py-1 rounded-md border border-[#EAEAEA]">
            <Clock className="w-3.5 h-3.5 text-amber-500" />
            <span>Hold Reserved: </span>
            <span className="font-mono font-semibold text-[#111111] tabular-nums">
              {timeFormatted}
            </span>
          </div>

          <button
            onClick={onClose}
            className="text-[#717171] hover:text-[#111111] p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCompleteOrder} className="p-6 space-y-6">
          
          {/* Reservation Summary */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#717171]">
              Ticket Reservation Summary
            </h3>
            <div className="bg-slate-50 rounded-xl p-4 space-y-2 border border-slate-100 text-xs">
              {reservation.items.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between py-1 border-b border-slate-200/60 last:border-0">
                  <div>
                    <span className="font-semibold text-[#111111]">{item.ticketTypeName}</span>
                    <span className="text-[#717171] ml-1.5 font-mono">× {item.quantity}</span>
                    {item.seatInfo && (
                      <p className="text-[11px] text-[#717171]">{item.seatInfo}</p>
                    )}
                  </div>
                  <span className="font-mono font-semibold text-[#111111] tabular-nums">
                    {formatPrice(item.unitPriceCents * item.quantity, reservation.currency)}
                  </span>
                </div>
              ))}

              <div className="pt-2 flex items-center justify-between text-[#717171]">
                <span>Ticket Subtotal</span>
                <span className="font-mono tabular-nums">
                  {formatPrice(reservation.subtotalCents, reservation.currency)}
                </span>
              </div>

              <div className="flex items-center justify-between text-[#717171]">
                <span>Platform Service Fee</span>
                <span className="font-mono tabular-nums">
                  {formatPrice(reservation.serviceFeeCents, reservation.currency)}
                </span>
              </div>

              {appliedPromo && (
                <div className="flex items-center justify-between text-emerald-700 font-medium">
                  <span>Promo ({appliedPromo.code} · {appliedPromo.discountPercentage}% off)</span>
                  <span className="font-mono tabular-nums">
                    -{formatPrice(discountCents, reservation.currency)}
                  </span>
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-bold text-[#111111]">
                <span>Total Amount</span>
                <span className="font-mono tabular-nums text-base text-[#315EFB]">
                  {formatPrice(finalTotalCents, reservation.currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Promo Code Input */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#717171] flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5" />
              <span>Promotional / Access Code</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="e.g. ALLACCESS10"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                className="flex-1 text-xs px-3 py-2 border border-[#EAEAEA] rounded-lg font-mono focus:outline-hidden focus:border-[#315EFB]"
              />
              <button
                type="button"
                onClick={handleApplyPromo}
                className="px-3.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 rounded-lg text-[#111111] transition-colors"
              >
                Apply
              </button>
            </div>
            {promoError && (
              <p className="text-[11px] text-red-600 font-medium">{promoError}</p>
            )}
          </div>

          {/* Billing & Contact Information */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#717171]">
              Ticket Holder Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-[#717171] block mb-1">
                  Full Name (Matches ID)
                </label>
                <input
                  type="text"
                  required
                  value={billingName}
                  onChange={(e) => setBillingName(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-[#EAEAEA] rounded-lg focus:outline-hidden focus:border-[#315EFB]"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-[#717171] block mb-1">
                  Email (Tickets Sent Here)
                </label>
                <input
                  type="email"
                  required
                  value={billingEmail}
                  onChange={(e) => setBillingEmail(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-[#EAEAEA] rounded-lg focus:outline-hidden focus:border-[#315EFB]"
                />
              </div>
            </div>
          </div>

          {/* Payment Method (Stripe Test Simulation) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#717171]">
                Payment Method
              </h3>
              <span className="text-[11px] text-[#717171] flex items-center gap-1 font-mono">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Stripe 256-Bit Encrypted
              </span>
            </div>

            <div className="border border-[#EAEAEA] rounded-xl p-3.5 space-y-3 bg-white">
              <div className="flex items-center justify-between text-xs text-[#717171]">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-[#315EFB]" />
                  <span className="font-medium text-[#111111]">Card Details (Sandbox Mode)</span>
                </div>
                <span className="text-[11px] text-slate-400">Visa / Mastercard / Amex</span>
              </div>

              <input
                type="text"
                readOnly
                value={cardNumber}
                className="w-full text-xs px-3 py-2 border border-[#EAEAEA] rounded-lg font-mono bg-slate-50 text-[#111111]"
              />

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  readOnly
                  value={`Expires: ${cardExpiry}`}
                  className="text-xs px-3 py-2 border border-[#EAEAEA] rounded-lg font-mono bg-slate-50 text-[#717171]"
                />
                <input
                  type="text"
                  readOnly
                  value={`CVC: ${cardCvc}`}
                  className="text-xs px-3 py-2 border border-[#EAEAEA] rounded-lg font-mono bg-slate-50 text-[#717171]"
                />
              </div>
            </div>
          </div>

          {errorMessage && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Submit Action */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting || secondsRemaining <= 0}
              className="w-full py-3 px-4 bg-[#315EFB] hover:bg-[#254bd6] text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Authorizing Payment & Issuing Tickets...</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Pay {formatPrice(finalTotalCents, reservation.currency)} & Issue Digital Tickets</span>
                </>
              )}
            </button>
            <p className="text-[11px] text-center text-[#717171] mt-2">
              Official ticket issuer. Orders verified against server inventory and signed cryptographically.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
};
