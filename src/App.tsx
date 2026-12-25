import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  LayoutDashboard,
  ClipboardList,
  Users,
  Wrench,
  UserCheck,
  Database,
  CreditCard,
  Wallet,
  AlertOctagon,
  Banknote,
  Shield,
  MessageSquare,
  Bell,
  History,
  FileBarChart2,
  Settings,
  LogOut,
  Menu,
  X,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { auth, signInWithGoogle, logOut, authFetch, apiUrl, formatAuthError, TEMP_DIRECT_ACCESS } from './lib/firebase.ts';
import { MAPS_API_KEY } from './lib/mapsQuota.ts';
import {
  detectPortalFromLocation,
  getPortalMeta,
  getPortalUrl,
  isAdminRole,
  navigateToPortal,
  type PortalRole,
} from './lib/portalHost.ts';
import type { CatalogData, TechnicianItem, UserProfile } from './types/erp.ts';
import { LandingView } from './components/LandingView.tsx';
import { PartnerLandingView } from './components/PartnerLandingView.tsx';
import { AdminLoginView } from './components/AdminLoginView.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AdminComplaints } from './components/AdminComplaints.tsx';
import { AdminOperations } from './components/AdminOperations.tsx';
import { AdminFinance } from './components/AdminFinance.tsx';
import { AdminSystem } from './components/AdminSystem.tsx';
import { CustomerPortal } from './components/CustomerPortal.tsx';
import { TechnicianPortal } from './components/TechnicianPortal.tsx';

type AdminSection =
  | 'dashboard'
  | 'complaints'
  | 'active-complaints'
  | 'customers'
  | 'technicians'
  | 'free-technicians'
  | 'masters'
  | 'payments'
  | 'wallets'
  | 'penalties'
  | 'settlements'
  | 'users-roles'
  | 'feedback'
  | 'notifications'
  | 'audit-logs'
  | 'reports'
  | 'settings';

const NAV_GROUPS: Array<{ label: string; items: Array<{ key: AdminSection; label: string; icon: React.ComponentType<{ className?: string }> }> }> = [
  {
    label: 'Overview',
    items: [
      { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { key: 'complaints', label: 'All Complaints', icon: ClipboardList },
      { key: 'active-complaints', label: 'Active Complaints', icon: Wrench },
    ],
  },
  {
    label: 'Operations',
    items: [
      { key: 'customers', label: 'Customers', icon: Users },
      { key: 'technicians', label: 'Technicians', icon: UserCheck },
      { key: 'free-technicians', label: 'Free Technicians', icon: UserCheck },
      { key: 'masters', label: 'Service & Masters', icon: Database },
    ],
  },
  {
    label: 'Finance & Ledger',
    items: [
      { key: 'payments', label: 'Payments', icon: CreditCard },
      { key: 'wallets', label: 'Technician Wallets', icon: Wallet },
      { key: 'penalties', label: 'Penalties', icon: AlertOctagon },
      { key: 'settlements', label: 'Cash Settlements', icon: Banknote },
    ],
  },
  {
    label: 'Administration',
    items: [
      { key: 'reports', label: 'Reports & Export', icon: FileBarChart2 },
      { key: 'feedback', label: 'Customer Feedback', icon: MessageSquare },
      { key: 'notifications', label: 'Notifications', icon: Bell },
      { key: 'users-roles', label: 'Users & Permissions', icon: Shield },
      { key: 'audit-logs', label: 'Audit Logs', icon: History },
      { key: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [technicians, setTechnicians] = useState<TechnicianItem[]>([]);
  const [routePortal, setRoutePortal] = useState<PortalRole>(() => detectPortalFromLocation());
  const [section, setSection] = useState<AdminSection>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  const portalMeta = getPortalMeta(routePortal);

  useEffect(() => {
    document.title = portalMeta.title;
  }, [portalMeta.title]);

  useEffect(() => {
    const onPopState = () => setRoutePortal(detectPortalFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadCatalog = async () => {
    try {
      const res = await fetch(apiUrl('/api/public/catalog'));
      if (res.ok) setCatalog(await res.json());
    } catch {
      // Keep UI resilient
    }
  };

  const loadTechnicians = async () => {
    try {
      const res = await authFetch('/api/technicians');
      if (res.ok) setTechnicians((await res.json()).technicians ?? []);
    } catch {
      // Ignore if unprivileged
    }
  };

  const hydrateSession = async () => {
    try {
      const res = await authFetch('/api/me');
      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');

      if (!res.ok) {
        const j = isJson ? await res.json().catch(() => ({})) : {};
        if (!isJson && (res.status === 404 || res.status === 405)) {
          setAuthError('Backend API (/api/me) was not found on this host. Ensure the Express server and database are deployed and connected.');
        } else {
          setAuthError(j.error || `Could not load user profile (HTTP ${res.status}).`);
        }
        setUser(null);
        return;
      }
      if (!isJson) {
        setAuthError('Backend API (/api/me) returned HTML instead of JSON. Point VITE_API_BASE_URL to your running backend server or deploy the full-stack app together.');
        setUser(null);
        return;
      }
      const j = await res.json();
      if (!j?.user) {
        setAuthError('User profile response was empty. Please try signing in again.');
        setUser(null);
        return;
      }
      const profile: UserProfile = j.user;
      setUser(profile);
      setAuthError('');

      // When Firebase login is active and a technician signs in on root URL, route them to the partner app.
      if (!TEMP_DIRECT_ACCESS) {
        const detected = detectPortalFromLocation();
        if (profile.roleCode === 'TECHNICIAN' && !isAdminRole(profile.roleCode) && detected === 'customer') {
          navigateToPortal('technician');
          setRoutePortal('technician');
        }
      }

      const fetches: Promise<void>[] = [loadCatalog()];
      if (isAdminRole(profile.roleCode) || profile.technicianId) {
        fetches.push(loadTechnicians());
      }
      await Promise.all(fetches);
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : 'Unable to authenticate session.');
    }
  };

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    loadCatalog();
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser || TEMP_DIRECT_ACCESS) {
        // [TEMP DIRECT ACCESS] Automatically load real portal user without blocking on Firebase login.
        await hydrateSession();
      } else {
        setUser(null);
      }
      setAuthReady(true);
    });
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuota);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (authReady && TEMP_DIRECT_ACCESS && !auth.currentUser) {
      hydrateSession();
    }
  }, [routePortal]);

  const refreshProfile = async () => {
    try {
      const res = await authFetch('/api/me');
      if (res.ok) {
        const j = await res.json();
        if (j.user) setUser(j.user as UserProfile);
      }
    } catch {
      // Ignore transient refresh failure
    }
  };

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (e) {
      setAuthError(formatAuthError(e));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setUser(null);
    setTechnicians([]);
  };

  const quotaBanner = gmpQuotaExceeded ? (
    <div
      role="alert"
      className="sticky top-0 z-50 border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-950"
    >
      Google Maps demo quota exceeded. Some maps, address suggestions, or routes may be temporarily limited.{' '}
      <a
        href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
        target="_blank"
        rel="noreferrer"
        className="font-semibold underline hover:text-amber-800"
      >
        Learn how to add your own API key
      </a>
    </div>
  ) : null;

  const wrapWithMaps = (node: React.ReactNode) => {
    const content = (
      <>
        {quotaBanner}
        {node}
      </>
    );
    if (!MAPS_API_KEY) return content;
    return (
      <APIProvider apiKey={MAPS_API_KEY} language="en" region="IN">
        {content}
      </APIProvider>
    );
  };

  if (!authReady) {
    return wrapWithMaps(
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-sm font-medium text-slate-600">Loading {portalMeta.brand}...</div>
      </div>
    );
  }

  // Unauthenticated views — strictly separated by URL / subdomain
  if (!user) {
    if (routePortal === 'admin') {
      return wrapWithMaps(
        <AdminLoginView authBusy={authBusy} authError={authError} onSignIn={handleSignIn} />
      );
    }
    if (routePortal === 'technician') {
      return wrapWithMaps(
        <PartnerLandingView authBusy={authBusy} authError={authError} onSignIn={handleSignIn} />
      );
    }
    return wrapWithMaps(
      <LandingView
        catalog={catalog}
        authBusy={authBusy}
        authError={authError}
        onSignIn={handleSignIn}
      />
    );
  }

  const userIsAdmin = isAdminRole(user.roleCode);
  const userIsTechnician = user.roleCode === 'TECHNICIAN' || Boolean(user.technicianId);

  // Strict Access Guards when authenticated on the wrong subdomain/URL
  if (routePortal === 'admin' && !userIsAdmin) {
    const fallbackPortal: PortalRole = userIsTechnician ? 'technician' : 'customer';
    return wrapWithMaps(
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm space-y-4">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900">Access Restricted</h1>
          <p className="text-sm text-slate-600">
            This console is restricted to authorized AeroCool administrators. Your account ({user.email}) does not have admin permissions.
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <a
              href={getPortalUrl(fallbackPortal)}
              onClick={(e) => {
                e.preventDefault();
                navigateToPortal(fallbackPortal);
              }}
              className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800"
            >
              Go to {fallbackPortal === 'technician' ? 'Partner Portal' : 'Customer Site'}
            </a>
            <button
              onClick={handleSignOut}
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Sign Out & Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (routePortal === 'technician' && !userIsTechnician && !userIsAdmin) {
    return wrapWithMaps(
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm space-y-4">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-700">
            <Wrench className="h-5 w-5" />
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900">Partner Account Required</h1>
          <p className="text-sm text-slate-600">
            Your account ({user.email}) is not registered as a verified service partner yet. Contact AeroCool operations to activate partner access.
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <a
              href={getPortalUrl('customer')}
              onClick={(e) => {
                e.preventDefault();
                navigateToPortal('customer');
              }}
              className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800"
            >
              Return to Customer Portal
            </a>
            <button
              onClick={handleSignOut}
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Sign Out & Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentTitle =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.key === section)?.label ?? 'Dashboard';

  return wrapWithMaps(
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Admin Collapsible Sidebar — ONLY on /admin or admin.* */}
      {routePortal === 'admin' && (
        <aside
          className={`${
            sidebarOpen ? 'w-60' : 'w-16'
          } hidden shrink-0 flex-col border-r border-slate-200 bg-navy-950 text-slate-200 transition-all duration-200 lg:flex`}
        >
          <div className="flex h-14 items-center justify-between border-b border-white/10 px-4">
            {sidebarOpen && (
              <span className="font-display text-base font-extrabold tracking-tight text-white whitespace-nowrap">
                AeroCool ERP
              </span>
            )}
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              aria-label="Toggle sidebar"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
            {NAV_GROUPS.map((group) => (
              <div key={group.label} className="space-y-1">
                {sidebarOpen && (
                  <div className="px-2.5 text-[11px] font-medium text-slate-400">{group.label}</div>
                )}
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.key;
                  return (
                    <button
                      key={item.key}
                      onClick={() => setSection(item.key)}
                      title={item.label}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-navy-800 text-white'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {sidebarOpen && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Discreet dedicated portal links visible ONLY inside Admin ERP */}
          {sidebarOpen && (
            <div className="border-t border-white/10 px-3 py-3 space-y-1">
              <div className="px-2 text-[10px] font-medium text-slate-400">Separate App URLs</div>
              <a
                href={getPortalUrl('customer')}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-lg px-2 py-1.5 text-xs text-slate-300 hover:bg-white/5 hover:text-white"
              >
                <span>Customer Site</span>
                <ExternalLink className="h-3 w-3 opacity-70" />
              </a>
              <a
                href={getPortalUrl('technician')}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-lg px-2 py-1.5 text-xs text-slate-300 hover:bg-white/5 hover:text-white"
              >
                <span>Partner App</span>
                <ExternalLink className="h-3 w-3 opacity-70" />
              </a>
            </div>
          )}
        </aside>
      )}

      {/* Mobile Drawer — Admin only */}
      {routePortal === 'admin' && mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="flex w-64 flex-col bg-navy-950 p-4 text-slate-200 overflow-y-auto">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-display text-base font-extrabold text-white">AeroCool ERP</span>
              <button onClick={() => setMobileMenuOpen(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1">
              {NAV_GROUPS.map((g) => (
                <div key={g.label} className="mb-4 space-y-1">
                  <div className="px-2 text-[11px] text-slate-400">{g.label}</div>
                  {g.items.map((item) => (
                    <button
                      key={item.key}
                      onClick={() => {
                        setSection(item.key);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs ${
                        section === item.key ? 'bg-navy-800 text-white' : 'text-slate-300'
                      }`}
                    >
                      <item.icon className="h-4 w-4" />
                      {item.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="border-t border-white/10 pt-3 space-y-1">
              <a
                href={getPortalUrl('customer')}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/5"
              >
                <span>Customer Site</span>
                <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href={getPortalUrl('technician')}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/5"
              >
                <span>Partner App</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Pure, Role-Specific Top Bar (Zero cross-portal switchers) */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {routePortal === 'admin' && (
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="rounded p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
            )}
            <div className="flex min-w-0 items-center gap-2">
              <span className="font-display text-sm font-extrabold tracking-tight text-navy-900 whitespace-nowrap">
                {routePortal === 'technician' ? 'AeroCool Partner' : 'AeroCool'}
              </span>
              {routePortal === 'admin' && (
                <span className="truncate text-sm font-medium text-slate-500">/ {currentTitle}</span>
              )}
              {routePortal === 'customer' && (
                <span className="hidden text-xs text-slate-500 sm:inline">AC Care</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden text-right md:block">
              <div className="text-xs font-semibold text-slate-900 leading-none">{user.fullName}</div>
              {routePortal === 'admin' && (
                <div className="mt-0.5 text-[11px] text-slate-500 leading-none">{user.roleName}</div>
              )}
              {routePortal === 'technician' && (
                <div className="mt-0.5 text-[11px] text-emerald-700 leading-none">Verified Partner</div>
              )}
            </div>
            {auth.currentUser && (
              <button
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 p-4 lg:p-6">
          {routePortal === 'customer' && (
            <CustomerPortal user={user} catalog={catalog} onUserUpdated={refreshProfile} />
          )}
          {routePortal === 'technician' && (
            <TechnicianPortal
              catalog={catalog}
              technicians={technicians}
              defaultTechnicianId={user.technicianId}
            />
          )}
          {routePortal === 'admin' && (
            <>
              {section === 'dashboard' && <AdminDashboard />}
              {section === 'complaints' && (
                <AdminComplaints catalog={catalog} technicians={technicians} initialFilter="ALL" />
              )}
              {section === 'active-complaints' && (
                <AdminComplaints catalog={catalog} technicians={technicians} initialFilter="ACTIVE" />
              )}
              {(section === 'customers' ||
                section === 'technicians' ||
                section === 'free-technicians' ||
                section === 'masters') && (
                <AdminOperations
                  view={section}
                  catalog={catalog}
                  technicians={technicians}
                  onRefresh={() => {
                    loadCatalog();
                    loadTechnicians();
                  }}
                />
              )}
              {(section === 'payments' ||
                section === 'wallets' ||
                section === 'penalties' ||
                section === 'settlements') && (
                <AdminFinance
                  view={section}
                  technicians={technicians}
                  onRefresh={loadTechnicians}
                />
              )}
              {(section === 'users-roles' ||
                section === 'feedback' ||
                section === 'notifications' ||
                section === 'audit-logs' ||
                section === 'reports' ||
                section === 'settings') && <AdminSystem view={section} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
