import React, { useState } from 'react';
import { X, Mail, Lock, User, ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import {
  signInWithGoogle,
  signInWithEmail,
  registerWithEmail,
  resetPassword,
  formatAuthError,
} from '../lib/firebase.ts';

import type { PortalRole } from '../lib/portalHost.ts';

interface Props {
  open: boolean;
  onClose: () => void;
  externalError?: string;
  portal?: PortalRole;
}

type AuthMode = 'signin' | 'signup' | 'reset';

const PORTAL_COPY: Record<PortalRole, { signinTitle: string; signupTitle: string; subtitle: string; note: string; allowSignup: boolean }> = {
  customer: {
    signinTitle: 'Sign in to AeroCool',
    signupTitle: 'Create your account',
    subtitle: 'Book doorstep AC services, track your technician live, and view receipts.',
    note: 'Your customer profile and address book are set up automatically on first login.',
    allowSignup: true,
  },
  technician: {
    signinTitle: 'AeroCool Partner Sign In',
    signupTitle: 'Register as a Partner',
    subtitle: 'Accept nearby jobs, navigate to customer homes, and track your earnings.',
    note: 'Partner accounts require operations verification before receiving live job requests.',
    allowSignup: true,
  },
  admin: {
    signinTitle: 'Admin Console Sign In',
    signupTitle: 'Staff Sign In',
    subtitle: 'Authorized operations, dispatch, and accounts personnel only.',
    note: 'Role permissions and audit logging are enforced server-side.',
    allowSignup: false,
  },
};

export function AuthModal({ open, onClose, externalError, portal = 'customer' }: Props) {
  const copy = PORTAL_COPY[portal];
  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  if (!open) return null;

  const displayError = error || externalError || '';

  const handleGoogle = async () => {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await signInWithGoogle();
      onClose();
    } catch (e) {
      setError(formatAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setInfo('');
    try {
      if (mode === 'reset') {
        if (!email.trim()) {
          setError('Enter your email address to receive a password reset link.');
          return;
        }
        await resetPassword(email);
        setInfo('Password reset email sent. Check your inbox and spam folder.');
        return;
      }
      if (!email.trim() || password.length < 6) {
        setError('Enter a valid email and a password of at least 6 characters.');
        return;
      }
      if (mode === 'signup') {
        if (fullName.trim().length < 2) {
          setError('Please enter your full name.');
          return;
        }
        await registerWithEmail(fullName, email, password);
      } else {
        await signInWithEmail(email, password);
      }
      onClose();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="auth-modal-title" className="font-display text-xl font-bold text-slate-900">
              {mode === 'signin' ? copy.signinTitle : mode === 'signup' ? copy.signupTitle : 'Reset password'}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {copy.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* One-Click Google Sign-In */}
        <button
          type="button"
          onClick={handleGoogle}
          disabled={busy}
          className="mt-5 flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors disabled:opacity-60"
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          <span>{busy ? 'Connecting...' : 'Continue with Google'}</span>
        </button>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-[11px] font-medium text-slate-400">or use email</span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        {/* Mode Switcher */}
        {mode !== 'reset' && copy.allowSignup && (
          <div className="mb-4 grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError('');
                setInfo('');
              }}
              className={`rounded-md py-2 transition-colors ${
                mode === 'signin' ? 'bg-white text-navy-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
                setInfo('');
              }}
              className={`rounded-md py-2 transition-colors ${
                mode === 'signup' ? 'bg-white text-navy-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-700">Full Name</span>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
                />
              </div>
            </label>
          )}

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-700">Email Address</span>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
              />
            </div>
          </label>

          {mode !== 'reset' && (
            <label className="block">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">Password</span>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError('');
                      setInfo('');
                    }}
                    className="text-[11px] font-medium text-navy-800 hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
                />
              </div>
            </label>
          )}

          {displayError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {displayError}
            </div>
          )}

          {info && (
            <div role="status" className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{info}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 transition-colors disabled:opacity-60"
          >
            <span>
              {busy
                ? 'Please wait...'
                : mode === 'signin'
                ? 'Sign In'
                : mode === 'signup'
                ? 'Create Account'
                : 'Send Reset Link'}
            </span>
            {!busy && <ArrowRight className="h-4 w-4" />}
          </button>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError('');
                setInfo('');
              }}
              className="w-full py-1.5 text-center text-xs font-medium text-slate-600 hover:text-navy-900"
            >
              Back to Sign In
            </button>
          )}
        </form>

        <div className="mt-4 flex items-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span>{copy.note}</span>
        </div>
      </div>
    </div>
  );
}
