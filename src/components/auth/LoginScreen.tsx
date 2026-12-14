import React, { useState, useEffect } from 'react';
import { CreditCard, Lock, Mail, AlertCircle, CheckCircle2, ShieldCheck, UserCheck } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';

interface InviteInfo {
  valid: boolean;
  teacherName: string;
  email: string;
  schoolName: string;
  assignedClasses: string[];
  alreadyAccepted: boolean;
}

export const LoginScreen: React.FC = () => {
  const { login, refreshUser } = useAuth();
  const [inviteToken, setInviteToken] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('invite');
    }
    return null;
  });

  const [inviteInfo, setInviteInfo] = useState<InviteInfo | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mobile, setMobile] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!inviteToken) return;
    api
      .get<InviteInfo>(`/api/auth/invite/${encodeURIComponent(inviteToken)}`)
      .then((info) => {
        setInviteInfo(info);
        setEmail(info.email);
      })
      .catch((err) => {
        setInviteError(err instanceof Error ? err.message : 'Invitation link is invalid or expired.');
      });
  }, [inviteToken]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/api/auth/accept-invite', {
        token: inviteToken,
        password,
        mobile: mobile.trim() || undefined,
      }, 0);
      window.history.replaceState({}, '', '/');
      setInviteToken(null);
      await refreshUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not activate teacher account.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDevAccount = (devEmail: string, devPass: string) => {
    setEmail(devEmail);
    setPassword(devPass);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-[#1E3A8A] px-6 py-6 text-white">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <CreditCard className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Bal Bhavan International School</h1>
              <p className="text-xs text-blue-100">ID Card Management System 2.0</p>
            </div>
          </div>
        </div>

        <div className="p-6">
          {inviteToken && inviteError ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Invitation Unavailable</div>
                  <p className="text-xs mt-1">{inviteError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  window.history.replaceState({}, '', '/');
                  setInviteToken(null);
                  setInviteError(null);
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold transition-colors"
              >
                Go to Standard Sign In
              </button>
            </div>
          ) : inviteToken && inviteInfo ? (
            <form onSubmit={handleAcceptInvite} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-slate-700 space-y-1">
                <div className="font-semibold text-[#1E3A8A] flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4" />
                  Teacher Portal Activation
                </div>
                <div>
                  Welcome, <strong>{inviteInfo.teacherName}</strong> ({inviteInfo.email})
                </div>
                <div>
                  Assigned Classes:{' '}
                  <strong>
                    {inviteInfo.assignedClasses.length > 0
                      ? inviteInfo.assignedClasses.join(', ')
                      : 'Pending assignment'}
                  </strong>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Create Password (min 8 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                  placeholder="Enter a secure password"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Confirm Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                  placeholder="Re-enter password"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mobile Number (Optional)
                </label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                  placeholder="10-digit mobile number"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1E3A8A] hover:bg-[#172e6e] text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting ? 'Activating...' : 'Activate & Open Teacher Portal'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Sign in to your portal</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Role-based access for Administrators, Class Teachers, and Printing Operators.
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@balbhavan.edu.in"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="login-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1E3A8A] hover:bg-[#172e6e] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {submitting ? 'Signing in...' : 'Sign In'}
              </button>

              {import.meta.env.DEV && (
                <div className="pt-3 border-t border-slate-100">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">
                    Synthetic Development Accounts
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => fillDevAccount('admin@balbhavan.edu.in', 'Admin@2026')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-[#2563EB] hover:bg-blue-50/50 text-xs font-medium text-slate-700 transition-colors"
                    >
                      Admin
                    </button>
                    <button
                      type="button"
                      onClick={() => fillDevAccount('teacher@balbhavan.edu.in', 'Teacher@2026')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-[#2563EB] hover:bg-blue-50/50 text-xs font-medium text-slate-700 transition-colors"
                    >
                      Teacher
                    </button>
                    <button
                      type="button"
                      onClick={() => fillDevAccount('printer@balbhavan.edu.in', 'Printer@2026')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-[#2563EB] hover:bg-blue-50/50 text-xs font-medium text-slate-700 transition-colors"
                    >
                      Printer
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}
        </div>
      </div>

      <p className="mt-4 text-xs text-slate-500 flex items-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
        Private student records &amp; photographs are protected by role-based access control.
      </p>
    </div>
  );
};
