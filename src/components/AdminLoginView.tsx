import React, { useState } from 'react';
import { ShieldCheck, Lock, ArrowRight } from 'lucide-react';
import { AuthModal } from './AuthModal.tsx';

interface Props {
  authBusy: boolean;
  authError: string;
  onSignIn: () => void;
}

export function AdminLoginView({ authBusy, authError, onSignIn }: Props) {
  const [authModalOpen, setAuthModalOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col justify-between bg-navy-950 text-slate-100">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <span className="font-display text-lg font-extrabold tracking-tight text-white">AeroCool</span>
          <span className="text-xs font-medium text-slate-400">Operations Console</span>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
          <Lock className="h-3.5 w-3.5" />
          Restricted Access
        </span>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 items-center px-6 py-10">
        <div className="w-full rounded-2xl border border-white/10 bg-white p-7 text-slate-900 shadow-2xl">
          <div className="mb-6 space-y-1.5">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h1 className="pt-2 font-display text-2xl font-bold text-slate-900">Admin Sign In</h1>
            <p className="text-xs leading-relaxed text-slate-600">
              Sign in with an authorized administrator, dispatcher, service manager, or accounts email to access the ERP console.
            </p>
          </div>

          {authError && (
            <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {authError}
            </div>
          )}

          <div className="space-y-3">
            <button
              onClick={onSignIn}
              disabled={authBusy}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 transition-colors disabled:opacity-60"
            >
              {authBusy ? 'Authenticating...' : 'Continue with Google'}
              {!authBusy && <ArrowRight className="h-4 w-4" />}
            </button>

            <button
              onClick={() => setAuthModalOpen(true)}
              disabled={authBusy}
              className="flex min-h-[44px] w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors disabled:opacity-60"
            >
              Sign in with Staff Email
            </button>
          </div>

          <p className="mt-5 border-t border-slate-100 pt-4 text-[11px] leading-relaxed text-slate-500">
            All administrative actions, assignments, wallet adjustments, and settlement approvals are protected by server-side RBAC and recorded in the audit log.
          </p>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-6 py-5 text-center text-[11px] text-slate-500">
        AeroCool Enterprise Operations & Finance ERP
      </footer>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        externalError={authError}
        portal="admin"
      />
    </div>
  );
}
