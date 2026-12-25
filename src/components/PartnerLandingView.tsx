import React, { useState } from 'react';
import { ArrowRight, Wallet, Navigation, Clock, ShieldCheck, CheckCircle2, Wrench } from 'lucide-react';
import { AuthModal } from './AuthModal.tsx';
import { getPortalUrl } from '../lib/portalHost.ts';

interface Props {
  authBusy: boolean;
  authError: string;
  onSignIn: () => void;
}

export function PartnerLandingView({ authBusy, authError, onSignIn }: Props) {
  const [authModalOpen, setAuthModalOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="font-display text-lg font-extrabold tracking-tight text-navy-900">
              AeroCool
            </span>
            <span className="text-xs font-semibold text-emerald-700">Partner</span>
          </div>
          <button
            onClick={() => setAuthModalOpen(true)}
            disabled={authBusy}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors disabled:opacity-60"
          >
            {authBusy ? 'Signing In...' : 'Partner Sign In'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-12 lg:py-20">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <Wrench className="h-3.5 w-3.5" />
              Technician & Service Partner App
            </p>
            <h1 className="font-display text-4xl font-extrabold leading-tight tracking-tight text-slate-900 [text-wrap:balance] lg:text-5xl">
              Accept nearby AC jobs and track every rupee you earn.
            </h1>
            <p className="max-w-lg text-base leading-relaxed text-slate-600">
              Receive verified customer bookings in your service area, navigate with live route ETA, log spare parts and photos, and manage wallet payouts seamlessly.
            </p>

            {authError && (
              <div className="max-w-md rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
                {authError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                onClick={onSignIn}
                disabled={authBusy}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-700 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors disabled:opacity-60"
              >
                {authBusy ? 'Connecting...' : 'Continue with Google'}
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => setAuthModalOpen(true)}
                disabled={authBusy}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors disabled:opacity-60"
              >
                Sign in with Email
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 space-y-5 shadow-xs">
              <div className="aspect-[16/10] overflow-hidden rounded-xl bg-slate-100">
                <img
                  src="/src/assets/images/service_ac_repair_1798193099867.jpg"
                  alt="Certified AC technician inspecting unit"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="flex items-start gap-2.5">
                  <Navigation className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <div>
                    <div className="font-semibold text-slate-900">Turn-by-Turn Routing</div>
                    <div className="text-slate-500">Exact pinned customer homes & ETA</div>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <div>
                    <div className="font-semibold text-slate-900">Instant Wallet Ledger</div>
                    <div className="text-slate-500">Transparent payouts & cash settlements</div>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <div>
                    <div className="font-semibold text-slate-900">Flexible Availability</div>
                    <div className="text-slate-500">Go online & check in GPS anytime</div>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <div>
                    <div className="font-semibold text-slate-900">Verified Badge</div>
                    <div className="text-slate-500">Build ratings & repeat bookings</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <section className="mt-16 grid grid-cols-1 gap-6 border-t border-slate-200 pt-10 md:grid-cols-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              1. Sign In & Verify
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Log in with your partner account and confirm your skills and service zones with operations.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              2. Accept Nearby Jobs
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              View live AC requests assigned to your area, check route ETA, and accept with one tap.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              3. Complete & Settle
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Add diagnosis, parts, and before/after photos, collect payment, and track your wallet balance.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-slate-500">
          <span>AeroCool Service Partner Portal</span>
          <a href={getPortalUrl('customer')} className="hover:text-navy-900 hover:underline">
            Looking to book AC service? Visit Customer Site
          </a>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        externalError={authError}
        portal="technician"
      />
    </div>
  );
}
