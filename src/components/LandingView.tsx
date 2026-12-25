import React, { useState } from 'react';
import {
  ArrowRight,
  ShieldCheck,
  MapPin,
  CheckCircle2,
  Clock,
  Navigation,
  Star,
} from 'lucide-react';
import { formatINR } from '../lib/format.ts';
import type { CatalogData, ServiceArea } from '../types/erp.ts';
import type { ParsedGoogleAddress } from '../lib/mapsQuota.ts';
import { getPortalUrl } from '../lib/portalHost.ts';
import { GoogleAddressInput } from './GoogleAddressInput.tsx';
import { AuthModal } from './AuthModal.tsx';

interface Props {
  catalog: CatalogData | null;
  authBusy: boolean;
  authError: string;
  onSignIn: () => void;
}

const SERVICE_FALLBACK_IMAGES: Record<string, string> = {
  AC_SERVICE: '/src/assets/images/service_ac_cleaning_1798193093800.jpg',
  GAS_FILLING: '/src/assets/images/service_gas_filling_1798193096343.jpg',
  REPAIR: '/src/assets/images/service_ac_repair_1798193099867.jpg',
  AC_INSTALL: '/src/assets/images/ac_service_hero_1798193094837.jpg',
};

function findMatchingArea(areas: ServiceArea[], parsed: ParsedGoogleAddress): ServiceArea | null {
  const pin = parsed.pincode.trim();
  const city = parsed.city.toLowerCase();
  const text = parsed.formattedAddress.toLowerCase();
  if (pin) {
    const byPin = areas.find((a) => a.pincodePrefix && pin.startsWith(a.pincodePrefix));
    if (byPin) return byPin;
  }
  const byName = areas.find((a) => text.includes(a.name.toLowerCase()));
  if (byName) return byName;
  if (city) {
    const byCity = areas.find((a) => a.city.toLowerCase() === city);
    if (byCity) return byCity;
  }
  return null;
}

export function LandingView({ catalog, authBusy, authError, onSignIn }: Props) {
  const services = catalog?.services ?? [];
  const areas = catalog?.serviceAreas ?? [];
  const [checkAddr, setCheckAddr] = useState('');
  const [coverageMatch, setCoverageMatch] = useState<{ matched: boolean; label: string } | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const handleSelectAddress = (parsed: ParsedGoogleAddress) => {
    const hit = findMatchingArea(areas, parsed);
    if (hit) {
      setCoverageMatch({
        matched: true,
        label: `Service available in ${hit.name} (${hit.city}). Same-day slots open.`,
      });
    } else {
      setCoverageMatch({
        matched: false,
        label: `We checked ${parsed.city || parsed.formattedAddress}. Sign in to request doorstep service in your area.`,
      });
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Clean Consumer-Only Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-3.5">
          <a href="#top" className="font-display text-lg font-extrabold tracking-tight text-navy-900 whitespace-nowrap shrink-0">
            AeroCool
          </a>
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <a href="#services" className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0">Services</a>
            <a href="#how-it-works" className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0">How It Works</a>
            <a href="#assurance" className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0">Promise</a>
          </nav>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setAuthModalOpen(true)}
              disabled={authBusy}
              className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {authBusy ? 'Signing In...' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Split with Google Address Coverage Checker */}
      <section id="top" className="mx-auto max-w-7xl px-6 py-12 lg:py-20">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-center space-y-6 lg:col-span-6">
            <p className="text-xs font-semibold tracking-wide text-navy-700">
              Trusted Home AC Care & Repair
            </p>
            <h1 className="max-w-xl font-display text-4xl font-extrabold leading-tight tracking-tight text-slate-900 [text-wrap:balance] lg:text-5xl">
              AC service & repair at your doorstep, done right.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-slate-600">
              Foam-jet deep cleaning, gas charging, PCB repairs, and split/window AC installation by background-verified professionals with upfront pricing and a 30-day service warranty.
            </p>

            {/* Instant Google Address Serviceability Bar */}
            <div className="max-w-lg rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <MapPin className="h-3.5 w-3.5 text-navy-800" />
                Check service availability at your address
              </label>
              <GoogleAddressInput
                value={checkAddr}
                onChange={(v) => {
                  setCheckAddr(v);
                  if (!v.trim()) setCoverageMatch(null);
                }}
                onSelectAddress={handleSelectAddress}
                placeholder="Enter your society, street, or pincode..."
                allowGps={false}
                isAuthenticated={false}
              />
              {coverageMatch && (
                <div className={`flex items-start gap-2 text-xs ${coverageMatch.matched ? 'text-emerald-800' : 'text-amber-800'}`}>
                  <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${coverageMatch.matched ? 'text-emerald-600' : 'text-amber-600'}`} />
                  <span>{coverageMatch.label}</span>
                </div>
              )}
            </div>

            {authError && (
              <div className="max-w-md rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
                {authError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                onClick={onSignIn}
                disabled={authBusy}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-navy-900 px-6 py-3 text-sm font-semibold text-white hover:bg-navy-800 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {authBusy ? 'Connecting...' : 'Book Now with Google'}
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => setAuthModalOpen(true)}
                disabled={authBusy}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                Sign in with Email
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[320px] overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
              <img
                src="/src/assets/images/ac_service_hero_1798193094837.jpg"
                alt="HVAC technician servicing a modern wall-mounted split air conditioner"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Service Guarantees Strip */}
        <div id="assurance" className="mt-12 grid grid-cols-2 gap-6 border-t border-b border-slate-200 py-7 md:grid-cols-4">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 font-display text-lg font-bold text-navy-900 tabular-nums">
              <ShieldCheck className="h-4 w-4 text-emerald-700" /> Verified Pros
            </div>
            <div className="text-xs text-slate-600">Background-checked & trained AC experts</div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 font-display text-lg font-bold text-navy-900 tabular-nums">
              <Clock className="h-4 w-4 text-navy-800" /> 30-Day Warranty
            </div>
            <div className="text-xs text-slate-600">Post-service assurance & digital receipt</div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 font-display text-lg font-bold text-navy-900 tabular-nums">
              <Navigation className="h-4 w-4 text-navy-800" /> Live Tracking
            </div>
            <div className="text-xs text-slate-600">Doorstep pinning & real-time arrival ETA</div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 font-display text-lg font-bold text-navy-900 tabular-nums">
              <Star className="h-4 w-4 text-amber-500 fill-amber-400" /> Upfront Pricing
            </div>
            <div className="text-xs text-slate-600">Standardized rates with zero surprises</div>
          </div>
        </div>
      </section>

      {/* Services Grid (Pure Customer Rates Only) */}
      <section id="services" className="bg-slate-50 py-16">
        <div className="mx-auto max-w-7xl px-6 space-y-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl font-bold text-slate-900 lg:text-3xl">Popular AC Services</h2>
              <p className="mt-2 text-sm text-slate-600">
                Choose a service below to book your preferred time slot. Spare parts, if required, are quoted and approved before work begins.
              </p>
            </div>
            <button
              onClick={() => setAuthModalOpen(true)}
              disabled={authBusy}
              className="text-sm font-semibold text-navy-800 hover:underline whitespace-nowrap"
            >
              Sign in to book →
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {services.map((svc) => (
              <div key={svc.id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="aspect-[4/3] w-full bg-slate-100">
                  <img
                    src={svc.imageUrl || SERVICE_FALLBACK_IMAGES[svc.code] || '/src/assets/images/ac_service_hero_1798193094837.jpg'}
                    alt={svc.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-1 flex-col p-5 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-slate-900">{svc.name}</h3>
                    <span className="font-display text-base font-bold text-navy-900 tabular-nums">{formatINR(svc.customerCharge)}</span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 flex-1">{svc.description}</p>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                    <span className="text-slate-500 tabular-nums">~{svc.estimatedMinutes} min · Fixed charge</span>
                    <button
                      onClick={() => setAuthModalOpen(true)}
                      disabled={authBusy}
                      className="font-semibold text-navy-800 hover:underline"
                    >
                      Book
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="bg-white py-16">
        <div className="mx-auto max-w-7xl px-6">
          <h2 className="font-display text-2xl font-bold text-slate-900">How AeroCool Works</h2>
          <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-3">
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <div className="font-mono text-xs font-semibold text-navy-700">01</div>
              <h3 className="font-display text-base font-bold text-slate-900">Pick service & pin your address</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Select your AC brand, issue, preferred time slot, and exact doorstep pin for smooth arrival.
              </p>
            </div>
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <div className="font-mono text-xs font-semibold text-navy-700">02</div>
              <h3 className="font-display text-base font-bold text-slate-900">Verified AC expert assigned</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                We match a nearby trained expert for your AC type and send instant confirmation and ETA updates.
              </p>
            </div>
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <div className="font-mono text-xs font-semibold text-navy-700">03</div>
              <h3 className="font-display text-base font-bold text-slate-900">Track, verify & pay easily</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Review service photos, approve work completion, pay via UPI, Card, or Cash, and download your invoice.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-slate-50 py-7">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-slate-500">
          <span>AeroCool — AC Service & Repair at Home</span>
          <a
            href={getPortalUrl('technician')}
            className="text-slate-500 hover:text-navy-900 hover:underline transition-colors"
          >
            Become a Service Partner
          </a>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        externalError={authError}
        portal="customer"
      />
    </div>
  );
}
