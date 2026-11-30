import React, { useState } from 'react';
import { X, Send, AlertCircle } from 'lucide-react';
import { DigitalTicket } from '../types';
import { api } from '../lib/api';

interface TransferModalProps {
  ticket: DigitalTicket;
  onClose: () => void;
  onSuccess: (updatedTicket: DigitalTicket) => void;
}

export const TransferModal: React.FC<TransferModalProps> = ({
  ticket,
  onClose,
  onSuccess,
}) => {
  const [toName, setToName] = useState('');
  const [toEmail, setToEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toName.trim() || !toEmail.trim()) {
      setError('Please provide the recipient name and email.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const updated = await api.transferTicket({
        ticketId: ticket.id,
        toEmail: toEmail.trim(),
        toName: toName.trim(),
      });
      onSuccess(updated);
    } catch (err: any) {
      setError(err.message || 'Transfer failed');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-md w-full border border-[#EAEAEA] shadow-2xl overflow-hidden p-6 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-[#EAEAEA]">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-[#315EFB]" />
            <h3 className="text-base font-bold text-[#111111]">Transfer Digital Ticket</h3>
          </div>
          <button onClick={onClose} className="text-[#717171] hover:text-[#111111]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-[#717171]">
          Transferring this ticket will instantly revoke your current barcode and generate a new cryptographically verified pass for the recipient.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-[#111111] block mb-1">
              Recipient Full Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Jordan Smith"
              value={toName}
              onChange={(e) => setToName(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-[#EAEAEA] rounded-lg focus:outline-hidden focus:border-[#315EFB]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-[#111111] block mb-1">
              Recipient Email Address
            </label>
            <input
              type="email"
              required
              placeholder="recipient@example.com"
              value={toEmail}
              onChange={(e) => setToEmail(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-[#EAEAEA] rounded-lg focus:outline-hidden focus:border-[#315EFB]"
            />
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 px-4 text-xs font-semibold border border-[#EAEAEA] rounded-xl hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 py-2.5 px-4 text-xs font-semibold bg-[#315EFB] hover:bg-[#254bd6] text-white rounded-xl transition-colors disabled:opacity-50"
            >
              {isSubmitting ? 'Transferring...' : 'Confirm Transfer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
