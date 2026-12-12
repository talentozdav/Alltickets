import React, { useState } from 'react';
import { X, ShieldCheck, CheckCircle2, AlertCircle, Copy } from 'lucide-react';
import { CurrencyCode, PaymentMethodId, VipExperienceItem, VipRequestRecord } from '../types';
import { formatConvertedPrice, formatPrice } from '../lib/formatters';
import { api } from '../lib/api';

interface VipRequestModalProps {
  experience: VipExperienceItem;
  currency: CurrencyCode;
  defaultName?: string;
  defaultEmail?: string;
  onClose: () => void;
  onSubmitted?: (request: VipRequestRecord) => void;
}

export const VipRequestModal: React.FC<VipRequestModalProps> = ({
  experience,
  currency,
  defaultName = '',
  defaultEmail = '',
  onClose,
  onSubmitted,
}) => {
  const [applicantName, setApplicantName] = useState(defaultName);
  const [applicantEmail, setApplicantEmail] = useState(defaultEmail);
  const [preferredCity, setPreferredCity] = useState('');
  const [preferredDates, setPreferredDates] = useState('');
  const [packageNotes, setPackageNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>('bitcoin');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRequest, setSubmittedRequest] = useState<VipRequestRecord | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await api.createVipRequest({
        vipExperienceId: experience.id,
        applicantName: applicantName.trim(),
        applicantEmail: applicantEmail.trim(),
        preferredCity: preferredCity.trim() || undefined,
        preferredDates: preferredDates.trim() || undefined,
        packageNotes: packageNotes.trim() || undefined,
        paymentMethod,
      });
      setSubmittedRequest(res.request);
      if (onSubmitted) onSubmitted(res.request);
    } catch (err: any) {
      setError(err.message || 'Unable to submit VIP Approval Certificate request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyRequestId = async () => {
    if (!submittedRequest) return;
    try {
      await navigator.clipboard.writeText(submittedRequest.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback not critical
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full border border-[#EAEAEA] shadow-2xl overflow-hidden my-8">
        <div className="px-6 py-4 border-b border-[#EAEAEA] flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#315EFB]" />
            <h2 className="text-base font-bold text-[#111111]">VIP Approval Certificate Request</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close VIP request modal" className="text-[#717171] hover:text-[#111111]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 border border-[#EAEAEA] flex items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-[#315EFB]">
                {experience.categoryLabel}
              </p>
              <h3 className="text-base font-bold text-[#111111]">{experience.celebrityName}</h3>
              <p className="text-[11px] text-[#717171]">Status: {experience.status.replaceAll('_', ' ')}</p>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[11px] text-[#717171] block">Guide Price</span>
              <span className="text-xl font-bold font-mono text-[#111111] tabular-nums">
                {formatConvertedPrice(experience.basePriceCents, experience.currency, currency)}
              </span>
              {currency !== experience.currency && (
                <span className="block text-[10px] text-[#717171] font-mono">
                  Settled at {formatPrice(experience.basePriceCents, experience.currency)}
                </span>
              )}
            </div>
          </div>

          <p className="text-xs text-[#717171] leading-relaxed">
            {experience.description}
          </p>

          {!submittedRequest ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="font-semibold text-[#111111]">
                  Full Name
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={applicantName}
                    onChange={(e) => setApplicantName(e.target.value)}
                    placeholder="Your legal name"
                    className="mt-1 w-full px-3 py-2 border border-[#EAEAEA] rounded-lg font-normal focus:outline-hidden focus:border-[#315EFB]"
                  />
                </label>
                <label className="font-semibold text-[#111111]">
                  Contact Email
                  <input
                    type="email"
                    required
                    value={applicantEmail}
                    onChange={(e) => setApplicantEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full px-3 py-2 border border-[#EAEAEA] rounded-lg font-normal focus:outline-hidden focus:border-[#315EFB]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="font-semibold text-[#111111]">
                  Preferred City / Region
                  <input
                    type="text"
                    value={preferredCity}
                    onChange={(e) => setPreferredCity(e.target.value)}
                    placeholder="London, New York, Paris..."
                    className="mt-1 w-full px-3 py-2 border border-[#EAEAEA] rounded-lg font-normal focus:outline-hidden focus:border-[#315EFB]"
                  />
                </label>
                <label className="font-semibold text-[#111111]">
                  Target Event Date / Window
                  <input
                    type="text"
                    value={preferredDates}
                    onChange={(e) => setPreferredDates(e.target.value)}
                    placeholder="e.g. Summer 2027 tour dates"
                    className="mt-1 w-full px-3 py-2 border border-[#EAEAEA] rounded-lg font-normal focus:outline-hidden focus:border-[#315EFB]"
                  />
                </label>
              </div>

              <label className="block font-semibold text-[#111111]">
                Preferred Settlement Method (after approval)
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodId)}
                  className="mt-1 w-full px-3 py-2 border border-[#EAEAEA] rounded-lg bg-white font-normal"
                >
                  <option value="bitcoin">Bitcoin (BTC)</option>
                  <option value="paypal">PayPal</option>
                  <option value="cash_app">Cash App</option>
                  <option value="zelle">Zelle</option>
                  <option value="venmo">Venmo</option>
                  <option value="chime">Chime</option>
                </select>
              </label>

              <label className="block font-semibold text-[#111111]">
                Concierge & Verification Notes
                <textarea
                  rows={2}
                  value={packageNotes}
                  onChange={(e) => setPackageNotes(e.target.value)}
                  placeholder="Specify seating tier, guest count, or official tour event date..."
                  className="mt-1 w-full px-3 py-2 border border-[#EAEAEA] rounded-lg font-normal focus:outline-hidden focus:border-[#315EFB]"
                />
              </label>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 leading-relaxed">
                Submitting a request does not charge you or guarantee celebrity availability. AllTickets reviews official scheduling and authorization before issuing payment instructions and VIP Approval Certificate documentation.
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="py-2 px-4 border border-[#EAEAEA] rounded-xl hover:bg-slate-50">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="py-2.5 px-5 bg-[#315EFB] hover:bg-[#254bd6] text-white font-semibold rounded-xl disabled:opacity-50"
                >
                  {isSubmitting ? 'Submitting Request...' : 'Submit VIP Approval Request'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2 text-emerald-900">
                <div className="flex items-center gap-2 font-bold text-sm text-emerald-800">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>VIP Approval Certificate Request Recorded</span>
                </div>
                <p>
                  Status: <strong className="uppercase">{submittedRequest.status.replaceAll('_', ' ')}</strong>. Track updates anytime in My Tickets using your email and tracking reference below:
                </p>
                <div className="flex items-center justify-between gap-2 bg-white border border-emerald-200 rounded-lg p-2.5">
                  <span className="font-mono text-[11px] text-[#111111] break-all">{submittedRequest.id}</span>
                  <button type="button" onClick={copyRequestId} className="inline-flex items-center gap-1 text-[#315EFB] font-semibold shrink-0">
                    <Copy className="w-3.5 h-3.5" />
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div className="flex justify-end">
                <button type="button" onClick={onClose} className="py-2.5 px-5 bg-[#111111] text-white font-semibold rounded-xl">
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
