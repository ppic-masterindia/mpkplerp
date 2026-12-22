import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
} from 'lucide-react';
import { UserAccount } from '../types/inventory';

interface LoginModalProps {
  currentUserId: string | null;
  users: UserAccount[];
  isOpen: boolean;
  onLoginUser: (user: UserAccount) => void;
  onCredentialLogin?: (payload: {
    username: string;
    password: string;
  }) => Promise<{ ok: boolean; user?: UserAccount; state?: unknown; error?: string }>;
  onChangePasswordByUsername?: (payload: {
    username: string;
    currentPassword: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onClose?: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  currentUserId,
  users,
  isOpen,
  onLoginUser,
  onCredentialLogin,
  onChangePasswordByUsername,
  onClose,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isPasswordMode, setIsPasswordMode] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);

  if (!isOpen) return null;

  const isStandaloneGate = currentUserId === null;

  const resetTransientState = () => {
    setPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setIsPasswordMode(false);
    setShowPassword(false);
    setShowNewPassword(false);
    setError(null);
    setSuccessMsg(null);
  };

  const handleClose = () => {
    resetTransientState();
    onClose?.();
  };

  const handleCredentialLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (isPasswordMode) {
      if (!onChangePasswordByUsername) return;
      if (newPassword.trim().length < 8) {
        setError('New password must be at least 8 characters.');
        return;
      }
      if (newPassword.trim() === password) {
        setError('New password must be different from your current password.');
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setError('New password and confirmation do not match.');
        return;
      }
      const res = await onChangePasswordByUsername({
        username: username.trim(),
        currentPassword: password,
        newPassword: newPassword.trim(),
      });
      if (!res.ok) {
        setError(res.error || 'Unable to change password.');
        return;
      }
      setPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setIsPasswordMode(false);
      setSuccessMsg(
        'Password updated and Plant Admin notified. You can now sign in with your new password.'
      );
      return;
    }

    if (onCredentialLogin) {
      const result = await onCredentialLogin({
        username: username.trim(),
        password,
      });
      if (!result.ok || !result.user) {
        setError(result.error || 'Invalid username or password.');
        return;
      }
      setUsername('');
      resetTransientState();
      onLoginUser(result.user);
      return;
    }

    const matched = users.find(
      (u) => u.username.toLowerCase() === username.trim().toLowerCase()
    );
    if (!matched) {
      setError('Invalid username or password. Check credentials or contact Plant Admin.');
      return;
    }
    if (!matched.isActive) {
      setError(`Account "${matched.username}" has been disabled by Plant Admin.`);
      return;
    }
    if (matched.password !== password) {
      setError('Incorrect password for this operator account.');
      return;
    }

    setUsername('');
    resetTransientState();
    onLoginUser(matched);
  };

  return (
    <div
      className={
        isStandaloneGate
          ? 'min-h-screen bg-gradient-to-b from-[#EDF4FF] via-[#F5F6F7] to-[#F5F6F7] flex flex-col justify-center py-8 px-4 sm:px-6'
          : 'fixed inset-0 z-50 bg-[#00144A]/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto'
      }
      role="dialog"
      aria-modal="true"
      aria-labelledby="rbac-login-title"
    >
      <div
        className={
          isStandaloneGate
            ? 'w-full max-w-lg mx-auto'
            : 'w-full max-w-lg bg-[#F5F6F7] border border-[#DCE3EC] rounded-2xl p-4 sm:p-5 shadow-[0_24px_60px_rgba(0,20,74,0.22)] my-8'
        }
      >
        {/* SAP.com Architectural Cobalt Masthead */}
        <div className="bg-gradient-to-r from-[#00144A] via-[#002A86] to-[#0057D2] text-white rounded-2xl px-5 py-4 border border-[#00359B]/40 flex flex-col gap-3 shadow-[0_10px_30px_rgba(0,42,134,0.18)]">
          <div className="flex items-center justify-between gap-3">
            <div className="h-10 px-2.5 rounded-xl bg-white border border-white/25 overflow-hidden shrink-0 flex items-center justify-center shadow-sm">
              {!logoError ? (
                <img
                  src="/assets/aistudio/master_logo_red_text.png"
                  alt="Master Serve Love logo"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="h-7 w-auto object-contain"
                />
              ) : (
                <span className="text-sm font-extrabold italic tracking-tight text-[#D61F26]">
                  Master
                </span>
              )}
            </div>
            {!isStandaloneGate && onClose && (
              <button
                type="button"
                onClick={handleClose}
                className="px-3 py-1.5 text-xs font-medium text-white bg-white/12 border border-white/20 rounded-lg hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
            )}
          </div>
          <div>
            <p className="text-[11px] font-mono font-semibold text-sky-300 tracking-wider uppercase">
              Mpee Kitchenette · Enterprise Manufacturing ERP
            </p>
            <h1
              id="rbac-login-title"
              className="mt-0.5 text-xl font-display font-bold text-white tracking-tight"
            >
              {isStandaloneGate ? 'Operator Sign-In & Role Access' : 'Switch Operator Account'}
            </h1>
            <p className="mt-1 text-xs text-sky-100/85">
              Sign in with your Admin-issued credentials. Workspace modules, T-Codes, and store
              locations enforce your plant permissions automatically.
            </p>
          </div>
        </div>

        {/* Credential Sign-In / Change Password Form */}
        <form
          onSubmit={handleCredentialLogin}
          className="mt-4 bg-white border border-[#DCE3EC] rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_2px_10px_rgba(0,20,74,0.04)]"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#DCE3EC]">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0070F2]" />
              <h2 className="text-sm font-display font-bold text-[#1D2D3E]">
                {isPasswordMode ? 'Change Account Password' : 'Sign In with Credentials'}
              </h2>
            </div>
            {onChangePasswordByUsername && (
              <button
                type="button"
                onClick={() => {
                  setIsPasswordMode((v) => !v);
                  setError(null);
                  setSuccessMsg(null);
                  setPassword('');
                  setNewPassword('');
                  setConfirmNewPassword('');
                }}
                className="text-xs font-semibold text-[#0070F2] hover:text-[#0057D2] hover:underline whitespace-nowrap shrink-0"
              >
                {isPasswordMode ? 'Back to Sign In' : 'Change Password'}
              </button>
            )}
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-start gap-2 text-xs text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setError(null);
                setSuccessMsg(null);
              }}
              placeholder="e.g., vikram.store"
              autoComplete="username"
              className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0070F2]"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {isPasswordMode ? 'Current Password' : 'Password'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                placeholder={isPasswordMode ? 'Enter current password' : 'Enter password'}
                autoComplete="current-password"
                className="w-full pl-3 pr-9 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0070F2]"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {isPasswordMode && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  New Password
                </label>
                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      setError(null);
                    }}
                    placeholder="Minimum 8 characters"
                    autoComplete="new-password"
                    className="w-full pl-3 pr-9 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0070F2]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                  >
                    {showNewPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirm New Password
                </label>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  value={confirmNewPassword}
                  onChange={(e) => {
                    setConfirmNewPassword(e.target.value);
                    setError(null);
                  }}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                  className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0070F2]"
                  required
                />
              </div>
            </>
          )}

          <button
            type="submit"
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0070F2] hover:bg-[#0057D2] rounded-lg shadow-[0_2px_8px_rgba(0,112,242,0.28)] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <span>{isPasswordMode ? 'Update Password' : 'Sign In to ERP Console'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-600 space-y-2">
            <div className="font-semibold text-slate-800">
              Department Logins · MPKS / MPKP / MPKW
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 font-mono text-[10.5px] text-slate-600 bg-slate-50 border border-slate-200 rounded-md p-2.5">
              <div className="truncate">
                <span className="text-slate-400">Store Inward:</span> vikram.store / store123
              </div>
              <div className="truncate">
                <span className="text-slate-400">Store Issue:</span> arjun.store / store234
              </div>
              <div className="truncate">
                <span className="text-slate-400">Prod (MPKP):</span> ramesh.prod / prod123
              </div>
              <div className="truncate">
                <span className="text-slate-400">Whse (MPKW):</span> suresh.warehouse / warehouse123
              </div>
              <div className="truncate">
                <span className="text-slate-400">Quality QC:</span> anita.quality / quality123
              </div>
              <div className="truncate">
                <span className="text-slate-400">Planning:</span> priya.plan / plan123
              </div>
              <div className="truncate">
                <span className="text-slate-400">Plant Admin:</span> rajesh.admin / admin123
              </div>
              <div className="truncate">
                <span className="text-slate-400">Director:</span> sanjay.director / director123
              </div>
              <div className="truncate">
                <span className="text-slate-400">Viewer:</span> meera.viewer / viewer123
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
