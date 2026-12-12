import React, { useState } from 'react';
import { X, Lock, Mail, User, AlertCircle, CheckCircle2, Globe } from 'lucide-react';
import { api } from '../lib/api';
import { Profile, CurrencyCode } from '../types';

interface CustomerAuthModalProps {
  initialMode?: 'login' | 'register' | 'reset';
  defaultRole?: 'customer' | 'organizer';
  onClose: () => void;
  onSuccess: (profile: Profile) => void;
}

export const CustomerAuthModal: React.FC<CustomerAuthModalProps> = ({
  initialMode = 'login',
  defaultRole = 'customer',
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'customer' | 'organizer'>(defaultRole);
  const [country, setCountry] = useState('United States');
  const [preferredCurrency, setPreferredCurrency] = useState<CurrencyCode>('USD');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetRequested, setResetRequested] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    setIsSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await api.login(email.trim(), password);
        onSuccess(res.profile);
      } else if (mode === 'register') {
        const res = await api.register({
          email: email.trim(),
          password,
          fullName: fullName.trim(),
          role,
          country,
          preferredCurrency,
        });
        onSuccess(res.profile);
      } else if (mode === 'reset') {
        if (!resetRequested) {
          const res = await api.forgotPassword(email.trim());
          setResetRequested(true);
          setStatusMessage(res.message);
        } else {
          const res = await api.resetPassword(resetToken.trim(), newPassword);
          setStatusMessage(res.message);
          setMode('login');
          setResetRequested(false);
          setResetToken('');
          setNewPassword('');
        }
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-md w-full border border-[#EAEAEA] shadow-2xl overflow-hidden p-6 space-y-5 my-8">
        <div className="flex items-center justify-between pb-3 border-b border-[#EAEAEA]">
          <div>
            <h2 className="text-base font-bold text-[#111111]">
              {mode === 'login'
                ? 'Sign In to AllTickets'
                : mode === 'register'
                  ? 'Create AllTickets Account'
                  : 'Reset Account Password'}
            </h2>
            <p className="text-xs text-[#717171]">
              Access your digital passes, VIP requests, and order history.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close sign in dialog" className="text-[#717171] hover:text-[#111111]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(null); setStatusMessage(null); }}
            className={`flex-1 py-1.5 rounded-md font-medium ${mode === 'login' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171]'}`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setMode('register'); setError(null); setStatusMessage(null); }}
            className={`flex-1 py-1.5 rounded-md font-medium ${mode === 'register' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171]'}`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => { setMode('reset'); setError(null); setStatusMessage(null); }}
            className={`flex-1 py-1.5 rounded-md font-medium ${mode === 'reset' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#717171]'}`}
          >
            Reset Password
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {mode === 'register' && (
            <div>
              <label className="font-semibold text-[#111111] block mb-1">Full Name</label>
              <div className="relative">
                <User className="w-4 h-4 absolute left-3 top-2.5 text-[#717171]" />
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alexander Wright"
                  className="w-full pl-9 pr-3 py-2 border border-[#EAEAEA] rounded-lg focus:outline-hidden focus:border-[#315EFB]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="font-semibold text-[#111111] block mb-1">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3 top-2.5 text-[#717171]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full pl-9 pr-3 py-2 border border-[#EAEAEA] rounded-lg focus:outline-hidden focus:border-[#315EFB]"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <label className="font-semibold text-[#111111] block mb-1">
                Password {mode === 'register' && '(min. 8 characters)'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-2.5 text-[#717171]" />
                <input
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2 border border-[#EAEAEA] rounded-lg focus:outline-hidden focus:border-[#315EFB]"
                />
              </div>
            </div>
          )}

          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-[#111111] block mb-1">Account Type</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'customer' | 'organizer')}
                  className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg bg-white"
                >
                  <option value="customer">Customer</option>
                  <option value="organizer">Event Organizer</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-[#111111] block mb-1">Currency</label>
                <select
                  value={preferredCurrency}
                  onChange={(e) => setPreferredCurrency(e.target.value as CurrencyCode)}
                  className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg bg-white"
                >
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="font-semibold text-[#111111] block mb-1">Country / Market</label>
                <div className="relative">
                  <Globe className="w-4 h-4 absolute left-3 top-2.5 text-[#717171]" />
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-[#EAEAEA] rounded-lg bg-white"
                  >
                    <option value="United States">United States</option>
                    <option value="United Kingdom">United Kingdom</option>
                    <option value="France">France</option>
                    <option value="Germany">Germany</option>
                    <option value="Spain">Spain</option>
                    <option value="Italy">Italy</option>
                    <option value="Netherlands">Netherlands</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {mode === 'reset' && resetRequested && (
            <>
              <div>
                <label className="font-semibold text-[#111111] block mb-1">Reset Code</label>
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste reset code from your email"
                  className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-[#111111] block mb-1">New Password (min. 8 characters)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 border border-[#EAEAEA] rounded-lg"
                />
              </div>
            </>
          )}

          {statusMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{statusMessage}</span>
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="py-2 px-4 border border-[#EAEAEA] rounded-xl hover:bg-slate-50">
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="py-2 px-5 bg-[#315EFB] hover:bg-[#254bd6] text-white font-semibold rounded-xl disabled:opacity-50"
            >
              {isSubmitting
                ? 'Processing...'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                    ? 'Create Account'
                    : resetRequested
                      ? 'Confirm Password Reset'
                      : 'Request Reset Code'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
