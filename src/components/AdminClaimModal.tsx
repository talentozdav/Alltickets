import React, { useState, useEffect } from 'react';
import { Shield, Lock, CheckCircle2, AlertCircle, X, KeyRound } from 'lucide-react';
import { api } from '../lib/api';

interface AdminClaimModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

export const AdminClaimModal: React.FC<AdminClaimModalProps> = ({ onClose, onSuccess }) => {
  const [adminStatus, setAdminStatus] = useState<{ isConfigured: boolean; isEnvSet: boolean } | null>(null);
  const [passcode, setPasscode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getAdminStatus().then(setAdminStatus).catch(console.error);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      if (adminStatus && !adminStatus.isConfigured) {
        if (newPassword.length < 8) {
          throw new Error('Master password must be at least 8 characters long.');
        }
        if (newPassword !== confirmPassword) {
          throw new Error('Passwords do not match.');
        }
        await api.claimAdmin(undefined, newPassword);
      } else {
        if (!passcode.trim()) {
          throw new Error('Administrator passcode is required.');
        }
        await api.claimAdmin(passcode.trim());
      }

      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please verify credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isFirstRun = adminStatus && !adminStatus.isConfigured;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-md w-full border border-[#EAEAEA] shadow-2xl overflow-hidden p-6 space-y-5">
        
        <div className="flex items-center justify-between pb-3 border-b border-[#EAEAEA]">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-amber-500" />
            <h3 className="text-base font-bold text-[#111111]">
              {isFirstRun ? 'First-Run Admin Setup' : 'Admin Portal Authentication'}
            </h3>
          </div>
          <button onClick={onClose} className="text-[#717171] hover:text-[#111111]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="text-xs text-[#717171] leading-relaxed">
          {isFirstRun ? (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1 text-amber-900">
              <span className="font-bold block">One-Time Administrator Claim</span>
              <p>No master passcode was detected in environment variables. Define the platform master admin password below to initialize access control.</p>
            </div>
          ) : (
            <p>SuperAdmin access requires cryptographic server verification. Enter your administrator master passcode to access moderation controls.</p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {isFirstRun ? (
            <>
              <div>
                <label className="font-semibold text-[#111111] block mb-1">
                  Create Master Password (min. 8 characters)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 absolute left-3 top-2.5 text-[#717171]" />
                  <input
                    type="password"
                    required
                    placeholder="••••••••••••"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-[#EAEAEA] rounded-lg focus:outline-hidden focus:border-[#315EFB]"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-[#111111] block mb-1">
                  Confirm Master Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-2.5 text-[#717171]" />
                  <input
                    type="password"
                    required
                    placeholder="••••••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-[#EAEAEA] rounded-lg focus:outline-hidden focus:border-[#315EFB]"
                  />
                </div>
              </div>
            </>
          ) : (
            <div>
              <label className="font-semibold text-[#111111] block mb-1">
                Administrator Passcode
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-2.5 text-[#717171]" />
                <input
                  type="password"
                  required
                  placeholder="Enter passcode"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 border border-[#EAEAEA] rounded-lg focus:outline-hidden focus:border-[#315EFB]"
                />
              </div>
              <p className="text-[11px] text-[#717171] mt-1">
                Tip: Configure <code>ADMIN_PASSCODE</code> in environment secrets for automated deployment.
              </p>
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="py-2 px-4 border border-[#EAEAEA] rounded-xl hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="py-2 px-5 bg-[#111111] hover:bg-black text-white font-semibold rounded-xl transition-colors disabled:opacity-50"
            >
              {isSubmitting ? 'Verifying...' : isFirstRun ? 'Claim & Authorize Admin' : 'Sign In as Admin'}
            </button>
          </div>
        </form>

      </div>
    </div>
  );
};
