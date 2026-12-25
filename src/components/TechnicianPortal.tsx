import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Wallet,
  Wrench,
  X,
  Phone,
  Navigation,
  RefreshCw,
  Star,
  AlertOctagon,
  Bell,
  UserCheck,
  Search,
  AlertTriangle,
  Power,
  Banknote,
  LocateFixed,
  Loader2,
  Map as MapIcon,
  List,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatINR, formatDateTime, humanStatus, statusTextColor } from '../lib/format.ts';
import { dispatchGmpQuotaExceeded } from '../lib/mapsQuota.ts';
import type { CatalogData, ComplaintItem, TechnicianItem } from '../types/erp.ts';
import { ComplaintDetailModal } from './ComplaintDetailModal.tsx';
import { Pagination } from './Pagination.tsx';
import { ServiceMapPanel } from './ServiceMapPanel.tsx';
import { AdminServiceMapView } from './AdminServiceMapView.tsx';

interface Props {
  catalog: CatalogData | null;
  technicians: TechnicianItem[];
  defaultTechnicianId: number | null;
}

interface TechDashboardKpis {
  todaysAssignedJobs: number;
  newRequests: number;
  pendingJobs: number;
  activeJobs: number;
  completedJobs: number;
  todaysEarnings: number;
  totalCommission: number;
  currentWalletBalance: number;
  cashPendingSettlement: number;
  pendingSettlementRequests: number;
  penaltiesTotal: number;
  performanceRating: number;
}

interface LedgerRow {
  id: number;
  transactionNumber: string;
  transactionType: string;
  creditAmount: string;
  debitAmount: string;
  cashInHandDelta?: string;
  newBalance: string;
  remarks: string;
  createdAt: string;
}

interface SettlementRow {
  id: number;
  settlementNumber: string;
  amount: string;
  paymentMode: string;
  referenceNumber: string;
  status: string;
  remarks: string;
  approvedAt: string | null;
  createdAt: string;
}

interface PenaltyRow {
  id: number;
  penaltyNumber: string;
  complaintNumber: string | null;
  penaltyType: string;
  amount: string;
  reason: string;
  status: string;
  reversalReason: string | null;
  createdAt: string;
}

interface FeedbackRow {
  id: number;
  complaintNumber: string;
  customerName: string;
  rating: number;
  technicianRating: number;
  comments: string;
  createdAt: string;
}

interface NotificationRow {
  id: number;
  title: string;
  message: string;
  isRead: boolean;
  complaintId: number | null;
  createdAt: string;
}

export function TechnicianPortal({ catalog, technicians, defaultTechnicianId }: Props) {
  const [activeTechId, setActiveTechId] = useState<number>(defaultTechnicianId || technicians[0]?.id || 0);
  const [tab, setTab] = useState<'jobs' | 'wallet' | 'settlement' | 'penalties' | 'ratings' | 'notifications' | 'profile'>('jobs');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Dashboard KPIs from PostgreSQL
  const [kpis, setKpis] = useState<TechDashboardKpis | null>(null);
  const [techProfile, setTechProfile] = useState<TechnicianItem | null>(null);

  // Jobs list (filtered + paginated)
  const [jobs, setJobs] = useState<ComplaintItem[]>([]);
  const [jobTotal, setJobTotal] = useState(0);
  const [jobPage, setJobPage] = useState(1);
  const [jobLimit, setJobLimit] = useState(10);
  const [jobFilter, setJobFilter] = useState<'ALL' | 'TECHNICIAN_ASSIGNED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED'>('ALL');
  const [jobSearch, setJobSearch] = useState('');
  const [jobViewMode, setJobViewMode] = useState<'list' | 'map'>('list');
  const [expandedMapJobId, setExpandedMapJobId] = useState<number | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);

  // Reject dialog
  const [rejectJobId, setRejectJobId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('Schedule conflict');

  // Wallet ledger
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerType, setLedgerType] = useState('ALL');

  // Settlements
  const [settlements, setSettlements] = useState<SettlementRow[]>([]);
  const [stlTotal, setStlTotal] = useState(0);
  const [stlPage, setStlPage] = useState(1);
  const [stlAmount, setStlAmount] = useState('');
  const [stlMode, setStlMode] = useState<'UPI' | 'BANK_TRANSFER' | 'CASH_DEPOSIT'>('UPI');
  const [stlRef, setStlRef] = useState('');
  const [stlRemarks, setStlRemarks] = useState('');

  // Penalties
  const [penalties, setPenalties] = useState<PenaltyRow[]>([]);
  const [penTotal, setPenTotal] = useState(0);
  const [penPage, setPenPage] = useState(1);

  // Ratings
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [fbTotal, setFbTotal] = useState(0);
  const [fbPage, setFbPage] = useState(1);

  // Notifications & Preferences
  const [notifs, setNotifs] = useState<NotificationRow[]>([]);
  const [notifTotal, setNotifTotal] = useState(0);
  const [notifPage, setNotifPage] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState({ pushEnabled: true, emailEnabled: true, smsEnabled: false, whatsappEnabled: false });

  useEffect(() => {
    if (!activeTechId && technicians[0]) setActiveTechId(technicians[0].id);
  }, [technicians, activeTechId]);

  const activeTech = technicians.find((t) => t.id === activeTechId) || techProfile;

  const loadDashboard = async () => {
    if (!activeTechId) return;
    const res = await authFetch(`/api/technicians/${activeTechId}/dashboard`);
    if (res.ok) {
      const j = await res.json();
      setKpis(j.kpis ?? null);
      if (j.technician) {
        const matched = technicians.find((t) => t.id === activeTechId);
        setTechProfile(matched ? { ...matched, ...j.technician } : j.technician);
      }
    }
  };

  const loadJobs = async () => {
    if (!activeTechId) return;
    const params = new URLSearchParams({
      scope: 'technician',
      technicianId: String(activeTechId),
      page: String(jobPage),
      limit: String(jobLimit),
    });
    if (jobFilter !== 'ALL') params.set('status', jobFilter);
    if (jobSearch.trim()) params.set('search', jobSearch.trim());
    const res = await authFetch(`/api/complaints?${params.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setJobs(j.complaints ?? []);
      setJobTotal(j.total ?? 0);
    }
  };

  const loadLedger = async () => {
    if (!activeTechId) return;
    const params = new URLSearchParams({ page: String(ledgerPage), limit: '15' });
    if (ledgerType !== 'ALL') params.set('type', ledgerType);
    const res = await authFetch(`/api/wallets/${activeTechId}/transactions?${params.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setLedger(j.transactions ?? []);
      setLedgerTotal(j.total ?? 0);
    }
  };

  const loadSettlements = async () => {
    if (!activeTechId) return;
    const res = await authFetch(`/api/settlements?technicianId=${activeTechId}&page=${stlPage}&limit=10`);
    if (res.ok) {
      const j = await res.json();
      setSettlements(j.settlements ?? []);
      setStlTotal(j.total ?? 0);
    }
  };

  const loadPenalties = async () => {
    if (!activeTechId) return;
    const res = await authFetch(`/api/penalties?technicianId=${activeTechId}&page=${penPage}&limit=10`);
    if (res.ok) {
      const j = await res.json();
      setPenalties(j.penalties ?? []);
      setPenTotal(j.total ?? 0);
    }
  };

  const loadFeedback = async () => {
    if (!activeTechId) return;
    const res = await authFetch(`/api/feedback?technicianId=${activeTechId}&page=${fbPage}&limit=10`);
    if (res.ok) {
      const j = await res.json();
      setFeedback(j.feedback ?? []);
      setFbTotal(j.total ?? 0);
    }
  };

  const loadNotifications = async () => {
    const [nRes, uRes, pRes] = await Promise.all([
      authFetch(`/api/notifications?role=TECHNICIAN&page=${notifPage}&limit=10`),
      authFetch('/api/notifications?role=TECHNICIAN&isRead=false&limit=1'),
      authFetch('/api/notifications/preferences'),
    ]);
    if (nRes.ok) {
      const j = await nRes.json();
      setNotifs(j.notifications ?? []);
      setNotifTotal(j.total ?? 0);
    }
    if (uRes.ok) setUnreadCount((await uRes.json()).total ?? 0);
    if (pRes.ok) {
      const j = await pRes.json();
      if (j.preferences) {
        setPrefs({
          pushEnabled: Boolean(j.preferences.pushEnabled),
          emailEnabled: Boolean(j.preferences.emailEnabled),
          smsEnabled: Boolean(j.preferences.smsEnabled),
          whatsappEnabled: Boolean(j.preferences.whatsappEnabled),
        });
      }
    }
  };

  const refreshAll = () => {
    loadDashboard();
    loadJobs();
    loadLedger();
    loadSettlements();
    loadPenalties();
    loadFeedback();
    loadNotifications();
  };

  useEffect(() => {
    setJobPage(1);
    setLedgerPage(1);
    setStlPage(1);
    setPenPage(1);
    setFbPage(1);
    refreshAll();
  }, [activeTechId]);

  useEffect(() => {
    loadJobs();
  }, [jobPage, jobLimit, jobFilter]);

  useEffect(() => {
    loadLedger();
  }, [ledgerPage, ledgerType]);

  useEffect(() => {
    loadSettlements();
  }, [stlPage]);

  useEffect(() => {
    loadPenalties();
  }, [penPage]);

  useEffect(() => {
    loadFeedback();
  }, [fbPage]);

  useEffect(() => {
    loadNotifications();
  }, [notifPage]);

  const toggleAvailability = async () => {
    if (!activeTechId || !activeTech) return;
    const next = activeTech.status === 'OFFLINE' ? 'AVAILABLE' : 'OFFLINE';
    setBusy(true);
    setBanner(null);
    try {
      const res = await authFetch(`/api/technicians/${activeTechId}/availability`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Could not update availability.');
      setBanner({ type: 'ok', text: `Status updated to ${humanStatus(next)}.` });
      await loadDashboard();
    } catch (e) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Status update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const checkInLiveGps = () => {
    if (!activeTechId || !navigator.geolocation) {
      setBanner({ type: 'err', text: 'Geolocation is not supported in this browser.' });
      return;
    }
    setGpsBusy(true);
    setBanner(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let detectedCity = '';
        try {
          const rev = await authFetch(`/api/geo/reverse?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`);
          if (rev.status === 429) dispatchGmpQuotaExceeded();
          if (rev.ok) {
            const j = await rev.json();
            detectedCity = j.result?.city || '';
          }
        } catch {
          // Proceed with coordinates even if reverse geocode fails
        }
        try {
          const res = await authFetch(`/api/technicians/${activeTechId}/location`, {
            method: 'PATCH',
            body: JSON.stringify({
              latitude: lat,
              longitude: lng,
              ...(detectedCity ? { city: detectedCity } : {}),
            }),
          });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || 'Could not save live GPS location.');
          setBanner({
            type: 'ok',
            text: `Live GPS updated${detectedCity ? ` (${detectedCity})` : ''} — ${lat.toFixed(4)}, ${lng.toFixed(4)}.`,
          });
          await Promise.all([loadDashboard(), loadJobs()]);
        } catch (err) {
          setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update location.' });
        } finally {
          setGpsBusy(false);
        }
      },
      () => {
        setGpsBusy(false);
        setBanner({ type: 'err', text: 'Location access denied. Enable GPS permission to share live ETA.' });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const respondToJob = async (jobId: number, decision: 'ACCEPT' | 'REJECT', reason?: string) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await authFetch(`/api/complaints/${jobId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Could not respond to job.');
      setRejectJobId(null);
      setBanner({
        type: 'ok',
        text: decision === 'ACCEPT' ? 'Job accepted. Customer contact & navigation unlocked.' : 'Job rejected and returned to dispatch queue.',
      });
      await Promise.all([loadDashboard(), loadJobs(), loadNotifications()]);
    } catch (e) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Action failed.' });
    } finally {
      setBusy(false);
    }
  };

  const advanceJobStatus = async (jobId: number, nextStatus: string, label: string) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await authFetch(`/api/complaints/${jobId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: nextStatus }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Could not update status.');
      setBanner({ type: 'ok', text: `Job marked as ${label}.` });
      await Promise.all([loadDashboard(), loadJobs()]);
    } catch (e) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Status update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const submitSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTechId || !stlAmount || !stlRef) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await authFetch('/api/settlements', {
        method: 'POST',
        body: JSON.stringify({
          technicianId: activeTechId,
          amount: Number(stlAmount),
          paymentMode: stlMode,
          referenceNumber: stlRef.trim(),
          remarks: stlRemarks.trim() || 'Submitted via Technician Portal',
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Settlement submission failed.');
      setStlAmount('');
      setStlRef('');
      setStlRemarks('');
      setBanner({ type: 'ok', text: `Settlement ${j.settlement?.settlementNumber || ''} submitted for admin approval.` });
      await Promise.all([loadDashboard(), loadSettlements()]);
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Unable to submit settlement.' });
    } finally {
      setBusy(false);
    }
  };

  const savePrefs = async (next: typeof prefs) => {
    setPrefs(next);
    const res = await authFetch('/api/notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify(next),
    });
    if (res.ok) setBanner({ type: 'ok', text: 'Notification preferences saved.' });
  };

  const nextActionForJob = (status: string): { next: string; label: string } | null => {
    switch (status) {
      case 'TECHNICIAN_ACCEPTED':
        return { next: 'TECHNICIAN_ON_THE_WAY', label: 'On The Way' };
      case 'TECHNICIAN_ON_THE_WAY':
        return { next: 'TECHNICIAN_ARRIVED', label: 'Mark Arrived' };
      case 'TECHNICIAN_ARRIVED':
        return { next: 'WORK_STARTED', label: 'Start Work' };
      case 'WORK_STARTED':
        return { next: 'WORK_COMPLETED', label: 'Complete Work' };
      default:
        return null;
    }
  };

  const skillNames = (activeTech?.skillIds ?? [])
    .map((id) => catalog?.services.find((s) => s.id === id)?.name)
    .filter(Boolean);
  const areaNames = (activeTech?.areaIds ?? [])
    .map((id) => catalog?.serviceAreas.find((a) => a.id === id)?.name)
    .filter(Boolean);

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-20 lg:pb-0">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Technician Field Portal</h1>
          <p className="text-xs text-slate-500">
            Accept requests, share live GPS ETA, navigate to customer sites, log diagnosis & parts, and settle cash.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {technicians.length > 1 && (
            <select
              value={activeTechId}
              onChange={(e) => setActiveTechId(Number(e.target.value))}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
            >
              {technicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName} ({t.employeeCode})
                </option>
              ))}
            </select>
          )}
          {activeTech && (
            <button
              type="button"
              disabled={gpsBusy}
              onClick={checkInLiveGps}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-navy-200 bg-navy-50 px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-navy-100 disabled:opacity-50"
            >
              {gpsBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LocateFixed className="h-3.5 w-3.5" />}
              {gpsBusy ? 'Updating GPS...' : 'Check-In GPS'}
            </button>
          )}
          {activeTech && (
            <button
              type="button"
              disabled={busy || activeTech.status === 'SUSPENDED'}
              onClick={toggleAvailability}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                activeTech.status === 'AVAILABLE' || activeTech.status === 'BUSY'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              {humanStatus(activeTech.status)}
            </button>
          )}
          <button
            type="button"
            onClick={refreshAll}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.type === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
            {banner.text}
          </span>
          <button onClick={() => setBanner(null)} aria-label="Dismiss">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* All 12 Real PostgreSQL Technician KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Today's Assigned</div>
          <div className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">{kpis?.todaysAssignedJobs ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-medium text-slate-500">New Requests</div>
          <div className="mt-1 font-display text-xl font-bold text-amber-700 tabular-nums">{kpis?.newRequests ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Pending Jobs</div>
          <div className="mt-1 font-display text-xl font-bold text-amber-700 tabular-nums">{kpis?.pendingJobs ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Active Jobs</div>
          <div className="mt-1 font-display text-xl font-bold text-navy-900 tabular-nums">{kpis?.activeJobs ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Completed Jobs</div>
          <div className="mt-1 font-display text-xl font-bold text-emerald-700 tabular-nums">{kpis?.completedJobs ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Performance Rating</div>
          <div className="mt-1 flex items-center gap-1 font-display text-xl font-bold text-slate-900 tabular-nums">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
            {(kpis?.performanceRating ?? Number(activeTech?.avgRating ?? 5)).toFixed(1)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Today's Earnings</div>
          <div className="mt-1 font-display text-lg font-bold text-emerald-700 tabular-nums">{formatINR(kpis?.todaysEarnings)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Total Commission</div>
          <div className="mt-1 font-display text-lg font-bold text-emerald-700 tabular-nums">{formatINR(kpis?.totalCommission)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Wallet Balance</div>
          <div className="mt-1 font-display text-lg font-bold text-navy-900 tabular-nums">{formatINR(kpis?.currentWalletBalance)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Cash Pending Settlement</div>
          <div className="mt-1 font-display text-lg font-bold text-amber-700 tabular-nums">{formatINR(kpis?.cashPendingSettlement)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Pending Settlements</div>
          <div className="mt-1 font-display text-lg font-bold text-slate-800 tabular-nums">{formatINR(kpis?.pendingSettlementRequests)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Penalties</div>
          <div className="mt-1 font-display text-lg font-bold text-rose-700 tabular-nums">{formatINR(kpis?.penaltiesTotal)}</div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {[
          { key: 'jobs', label: 'Jobs', icon: Wrench },
          { key: 'wallet', label: 'Wallet Ledger', icon: Wallet },
          { key: 'settlement', label: 'Cash Settlement', icon: Banknote },
          { key: 'penalties', label: 'Penalties', icon: AlertOctagon },
          { key: 'ratings', label: 'Ratings', icon: Star },
          { key: 'notifications', label: unreadCount > 0 ? `Alerts (${unreadCount})` : 'Alerts', icon: Bell },
          { key: 'profile', label: 'Profile', icon: UserCheck },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key as typeof tab)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                tab === t.key ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* JOBS TAB */}
      {tab === 'jobs' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'ALL', label: 'All' },
                { key: 'TECHNICIAN_ASSIGNED', label: 'New Requests' },
                { key: 'ACTIVE', label: 'Active' },
                { key: 'COMPLETED', label: 'Completed' },
                { key: 'CANCELLED', label: 'Cancelled' },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => {
                    setJobFilter(f.key as typeof jobFilter);
                    setJobPage(1);
                  }}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    jobFilter === f.key ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setJobViewMode('list')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${jobViewMode === 'list' ? 'bg-navy-900 text-white' : 'text-slate-600'}`}
                >
                  <List className="h-3.5 w-3.5" /> Cards
                </button>
                <button
                  type="button"
                  onClick={() => setJobViewMode('map')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${jobViewMode === 'map' ? 'bg-navy-900 text-white' : 'text-slate-600'}`}
                >
                  <MapIcon className="h-3.5 w-3.5" /> Map
                </button>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={jobSearch}
                  onChange={(e) => setJobSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setJobPage(1);
                      loadJobs();
                    }
                  }}
                  placeholder="Search complaint / customer..."
                  className="w-48 rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
            </div>
          </div>

          {jobViewMode === 'map' && (
            <AdminServiceMapView
              complaints={jobs}
              technicians={activeTech ? [activeTech] : []}
              onSelectComplaint={(id) => setSelectedId(id)}
              heightClass="h-[440px]"
            />
          )}

          <div className={`${jobViewMode === 'map' ? 'hidden' : ''} grid grid-cols-1 gap-4 md:grid-cols-2`}>
            {jobs.length === 0 ? (
              <div className="col-span-full rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                No jobs match this filter for the selected technician.
              </div>
            ) : (
              jobs.map((j) => {
                const isNew = j.status === 'TECHNICIAN_ASSIGNED';
                const authorized = !['NEW', 'PENDING_ASSIGNMENT', 'TECHNICIAN_ASSIGNED', 'REJECTED'].includes(j.status);
                const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  `${j.address}${j.serviceAreaName ? `, ${j.serviceAreaName}` : ''}`
                )}`;
                const nextStep = nextActionForJob(j.status);

                return (
                  <div key={j.id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-navy-900">{j.complaintNumber}</span>
                        <span className={`text-xs font-semibold ${statusTextColor(j.status)}`}>{humanStatus(j.status)}</span>
                      </div>
                      <div className="font-display text-sm font-bold text-slate-900">
                        {j.serviceTypeName} <span className="font-normal text-slate-500">· {j.acBrandName} {j.acTypeName}</span>
                      </div>
                      <div className="text-xs text-slate-700">
                        {j.customerName}
                        {authorized ? (
                          <span className="text-slate-500 tabular-nums"> · {j.mobile}</span>
                        ) : (
                          <span className="ml-1.5 text-[11px] font-medium text-amber-700">(Accept to unlock contact)</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">{j.address}</div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        Slot: {j.preferredDate} · {j.preferredTime}
                      </div>
                      {authorized && (
                        <div className="space-y-2 pt-1">
                          <div className="flex flex-wrap gap-2">
                            <a
                              href={`tel:${j.mobile}`}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Phone className="h-3 w-3" /> Call
                            </a>
                            <a
                              href={mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[34px] items-center gap-1 rounded border border-navy-200 bg-navy-50 px-2.5 py-1 text-[11px] font-medium text-navy-800 hover:bg-navy-100"
                            >
                              <Navigation className="h-3 w-3" /> Navigate
                            </a>
                            <button
                              type="button"
                              onClick={() => setExpandedMapJobId(expandedMapJobId === j.id ? null : j.id)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <MapIcon className="h-3 w-3" /> {expandedMapJobId === j.id ? 'Hide Route' : 'Route ETA'}
                            </button>
                          </div>
                          {expandedMapJobId === j.id && (
                            <ServiceMapPanel
                              customerAddress={`${j.address}${j.serviceAreaName ? `, ${j.serviceAreaName}` : ''}`}
                              customerLat={j.addressLat}
                              customerLng={j.addressLng}
                              technicianName={activeTech?.fullName}
                              technicianLat={activeTech?.currentLat ?? j.technicianLat}
                              technicianLng={activeTech?.currentLng ?? j.technicianLng}
                              heightClass="h-44"
                            />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Inline Reject Confirmation */}
                    {rejectJobId === j.id && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 space-y-2 text-xs">
                        <label className="block font-medium text-rose-900">Reason for rejecting {j.complaintNumber}</label>
                        <input
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          className="w-full rounded border border-rose-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => setRejectJobId(null)}
                            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px]"
                          >
                            Cancel
                          </button>
                          <button
                            disabled={busy || !rejectReason.trim()}
                            onClick={() => respondToJob(j.id, 'REJECT', rejectReason.trim())}
                            className="rounded bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                          >
                            Confirm Reject
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <div className="text-xs">
                        <span className="text-slate-500">Earning: </span>
                        <span className="font-bold text-emerald-700 tabular-nums">{formatINR(j.technicianAmount)}</span>
                        <span className={`ml-2 text-[11px] font-medium ${statusTextColor(j.paymentStatus)}`}>
                          {humanStatus(j.paymentStatus)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {isNew && (
                          <>
                            <button
                              disabled={busy}
                              onClick={() => respondToJob(j.id, 'ACCEPT')}
                              className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                            >
                              Accept
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => setRejectJobId(j.id)}
                              className="rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {nextStep && (
                          <button
                            disabled={busy}
                            onClick={() => advanceJobStatus(j.id, nextStep.next, nextStep.label)}
                            className="rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            {nextStep.label}
                          </button>
                        )}
                        <button
                          onClick={() => setSelectedId(j.id)}
                          className="rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
                        >
                          Open Job
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <Pagination
              page={jobPage}
              limit={jobLimit}
              total={jobTotal}
              label="jobs"
              onPageChange={setJobPage}
              onLimitChange={(l) => {
                setJobLimit(l);
                setJobPage(1);
              }}
            />
          </div>
        </div>
      )}

      {/* WALLET LEDGER */}
      {tab === 'wallet' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
            <select
              value={ledgerType}
              onChange={(e) => {
                setLedgerType(e.target.value);
                setLedgerPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            >
              <option value="ALL">All Transaction Types</option>
              <option value="COMMISSION">Commission</option>
              <option value="CASH_COLLECTION">Cash Collection</option>
              <option value="CASH_SETTLEMENT">Cash Settlement</option>
              <option value="PENALTY">Penalty</option>
              <option value="MANUAL_ADJUSTMENT">Manual Adjustment</option>
              <option value="REFUND">Refund / Reversal</option>
            </select>
            <div className="text-slate-600 tabular-nums">
              Current Balance: <strong className="text-navy-900">{formatINR(kpis?.currentWalletBalance)}</strong>
              <span className="mx-2 text-slate-300">|</span>
              Cash in Hand: <strong className="text-amber-700">{formatINR(kpis?.cashPendingSettlement)}</strong>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                    <th className="px-4 py-3">Transaction No.</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Credit</th>
                    <th className="px-4 py-3 text-right">Debit</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                    <th className="px-4 py-3">Remarks</th>
                    <th className="px-4 py-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledger.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">No wallet transactions found.</td>
                    </tr>
                  ) : (
                    ledger.map((tx) => (
                      <tr key={tx.id}>
                        <td className="px-4 py-3 font-mono font-semibold text-navy-800">{tx.transactionNumber}</td>
                        <td className="px-4 py-3 font-medium">{humanStatus(tx.transactionType)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{Number(tx.creditAmount) > 0 ? formatINR(tx.creditAmount) : '—'}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-rose-700">{Number(tx.debitAmount) > 0 ? formatINR(tx.debitAmount) : '—'}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold">{formatINR(tx.newBalance)}</td>
                        <td className="px-4 py-3 text-slate-600">{tx.remarks}</td>
                        <td className="px-4 py-3 text-slate-500 tabular-nums">{formatDateTime(tx.createdAt)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination page={ledgerPage} limit={15} total={ledgerTotal} label="entries" onPageChange={setLedgerPage} />
          </div>
        </div>
      )}

      {/* CASH SETTLEMENT */}
      {tab === 'settlement' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form onSubmit={submitSettlement} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 h-fit">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">Submit Cash Settlement</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Unsettled cash in hand:{' '}
                <strong className="text-amber-700 tabular-nums">{formatINR(kpis?.cashPendingSettlement)}</strong>
              </p>
              {(kpis?.cashPendingSettlement ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setStlAmount(String(kpis!.cashPendingSettlement))}
                  className="mt-1.5 text-[11px] font-medium text-navy-700 hover:underline"
                >
                  Fill full pending cash amount
                </button>
              )}
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-600">Settlement Amount (₹)</label>
                <input required type="number" min={1} step="0.01" value={stlAmount} onChange={(e) => setStlAmount(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Transfer Mode</label>
                <select value={stlMode} onChange={(e) => setStlMode(e.target.value as typeof stlMode)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="UPI">UPI</option>
                  <option value="BANK_TRANSFER">Bank Transfer (IMPS/NEFT)</option>
                  <option value="CASH_DEPOSIT">Branch Cash Deposit</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Transaction Reference / UTR</label>
                <input required value={stlRef} onChange={(e) => setStlRef(e.target.value)} placeholder="e.g., UPI4351982012" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Remarks (optional)</label>
                <input value={stlRemarks} onChange={(e) => setStlRemarks(e.target.value)} placeholder="Deposit branch / notes" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
            </div>
            <button disabled={busy} type="submit" className="w-full rounded-lg bg-navy-900 px-5 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
              Submit Settlement Request
            </button>
          </form>

          <div className="lg:col-span-2 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3 font-display text-sm font-bold text-slate-900">
              Settlement History
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                    <th className="px-4 py-3">Settlement No.</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {settlements.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-500">No settlement submissions yet.</td>
                    </tr>
                  ) : (
                    settlements.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3 font-mono font-semibold text-navy-800">{s.settlementNumber}</td>
                        <td className="px-4 py-3">{humanStatus(s.paymentMode)}</td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{s.referenceNumber}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold">{formatINR(s.amount)}</td>
                        <td className={`px-4 py-3 font-semibold ${statusTextColor(s.status)}`}>{humanStatus(s.status)}</td>
                        <td className="px-4 py-3 tabular-nums text-slate-500">{formatDateTime(s.createdAt)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination page={stlPage} limit={10} total={stlTotal} label="settlements" onPageChange={setStlPage} />
          </div>
        </div>
      )}

      {/* PENALTIES */}
      {tab === 'penalties' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3 font-display text-sm font-bold text-slate-900">
            Penalty History
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                  <th className="px-4 py-3">Penalty No.</th>
                  <th className="px-4 py-3">Complaint</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {penalties.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">No penalties recorded. Great job!</td>
                  </tr>
                ) : (
                  penalties.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono font-semibold text-navy-800">{p.penaltyNumber}</td>
                      <td className="px-4 py-3 font-mono">{p.complaintNumber || '—'}</td>
                      <td className="px-4 py-3">{humanStatus(p.penaltyType)}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {p.reason}
                        {p.reversalReason && <div className="text-[11px] text-emerald-700">Waiver: {p.reversalReason}</div>}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-rose-700">{formatINR(p.amount)}</td>
                      <td className={`px-4 py-3 font-semibold ${statusTextColor(p.status)}`}>{humanStatus(p.status)}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-500">{formatDateTime(p.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination page={penPage} limit={10} total={penTotal} label="penalties" onPageChange={setPenPage} />
        </div>
      )}

      {/* RATINGS & FEEDBACK */}
      {tab === 'ratings' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="font-display text-sm font-bold text-slate-900">Customer Ratings & Feedback</div>
            <div className="flex items-center gap-1 text-xs font-semibold text-slate-700 tabular-nums">
              <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
              Average: {(kpis?.performanceRating ?? 5).toFixed(1)} / 5
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            {feedback.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500">No customer feedback yet.</div>
            ) : (
              feedback.map((f) => (
                <div key={f.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-navy-800">{f.complaintNumber}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-medium text-slate-900">{f.customerName}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star key={i} className={`h-3.5 w-3.5 ${i < f.technicianRating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'}`} />
                      ))}
                      <span className="ml-1.5 text-[11px] text-slate-500 tabular-nums">
                        Tech {f.technicianRating}/5 · Service {f.rating}/5
                      </span>
                    </div>
                    {f.comments && <p className="text-slate-700">{f.comments}</p>}
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">{formatDateTime(f.createdAt)}</div>
                </div>
              ))
            )}
          </div>
          <Pagination page={fbPage} limit={10} total={fbTotal} label="reviews" onPageChange={setFbPage} />
        </div>
      )}

      {/* NOTIFICATIONS & PREFERENCES */}
      {tab === 'notifications' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                <Bell className="h-4 w-4 text-navy-700" /> Dispatch Alerts & Updates
              </div>
              {unreadCount > 0 && (
                <button
                  onClick={async () => {
                    await authFetch('/api/notifications/mark-all-read', { method: 'POST', body: JSON.stringify({ role: 'TECHNICIAN' }) });
                    loadNotifications();
                  }}
                  className="text-xs font-medium text-navy-700 hover:underline"
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-100">
              {notifs.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-slate-500">No notifications yet.</div>
              ) : (
                notifs.map((n) => (
                  <div key={n.id} className={`flex items-start justify-between gap-4 px-4 py-3 text-xs ${!n.isRead ? 'bg-navy-50/40' : ''}`}>
                    <div className="space-y-0.5">
                      <div className="font-semibold text-slate-900">
                        {!n.isRead && <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-navy-700 align-middle" />}
                        {n.title}
                      </div>
                      <div className="text-slate-600">{n.message}</div>
                      <div className="text-[11px] text-slate-400 tabular-nums">{formatDateTime(n.createdAt)}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {n.complaintId && (
                        <button onClick={() => setSelectedId(n.complaintId!)} className="text-[11px] font-medium text-navy-700 hover:underline">
                          Open
                        </button>
                      )}
                      {!n.isRead && (
                        <button
                          onClick={async () => {
                            await authFetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
                            loadNotifications();
                          }}
                          className="text-[11px] text-slate-500 hover:text-slate-800"
                        >
                          Read
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
            <Pagination page={notifPage} limit={10} total={notifTotal} label="alerts" onPageChange={setNotifPage} />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 h-fit">
            <h3 className="font-display text-sm font-bold text-slate-900">Notification Preferences</h3>
            <div className="space-y-3 text-xs">
              {[
                { key: 'pushEnabled', label: 'Push Alerts', desc: 'Instant new job assignment pings' },
                { key: 'emailEnabled', label: 'Email Summaries', desc: 'Daily settlement & wallet digests' },
                { key: 'smsEnabled', label: 'SMS Alerts', desc: 'Urgent dispatch & timeout reminders' },
                { key: 'whatsappEnabled', label: 'WhatsApp Alerts', desc: 'Customer slot confirmation notices' },
              ].map((item) => (
                <label key={item.key} className="flex cursor-pointer items-start justify-between gap-3 border-b border-slate-100 pb-2.5 last:border-0">
                  <div>
                    <div className="font-medium text-slate-900">{item.label}</div>
                    <div className="text-[11px] text-slate-500">{item.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={prefs[item.key as keyof typeof prefs]}
                    onChange={(e) => savePrefs({ ...prefs, [item.key]: e.target.checked })}
                    className="mt-0.5 rounded border-slate-300"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PROFILE */}
      {tab === 'profile' && activeTech && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900">{activeTech.fullName}</h3>
              <p className="text-xs text-slate-500 font-mono">{activeTech.employeeCode} · {activeTech.city}</p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className={`font-semibold ${activeTech.isVerified ? 'text-emerald-700' : 'text-amber-700'}`}>
                {activeTech.isVerified ? 'Verified Technician' : humanStatus(activeTech.verificationStatus)}
              </span>
              <span className={`font-semibold ${statusTextColor(activeTech.status)}`}>{humanStatus(activeTech.status)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
            <div>
              <div className="text-slate-500">Mobile</div>
              <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">{activeTech.mobile}</div>
            </div>
            <div>
              <div className="text-slate-500">Email</div>
              <div className="mt-0.5 font-semibold text-slate-900 truncate">{activeTech.email || '—'}</div>
            </div>
            <div>
              <div className="text-slate-500">Experience</div>
              <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">{activeTech.experienceYears} years</div>
            </div>
            <div>
              <div className="text-slate-500">Max Active Jobs</div>
              <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">{activeTech.maxActiveJobs}</div>
            </div>
            <div>
              <div className="text-slate-500">Accepted Jobs</div>
              <div className="mt-0.5 font-semibold text-emerald-700 tabular-nums">{activeTech.acceptedCount}</div>
            </div>
            <div>
              <div className="text-slate-500">Rejected Jobs</div>
              <div className="mt-0.5 font-semibold text-rose-700 tabular-nums">{activeTech.rejectedCount}</div>
            </div>
            <div>
              <div className="text-slate-500">Average Rating</div>
              <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">★ {Number(activeTech.avgRating).toFixed(1)} ({activeTech.totalRatings})</div>
            </div>
            <div>
              <div className="text-slate-500">Active Workload</div>
              <div className="mt-0.5 font-semibold text-navy-900 tabular-nums">{kpis?.activeJobs ?? activeTech.activeJobs}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 text-xs">
            <div>
              <div className="mb-1.5 font-semibold text-slate-600">Assigned Service Skills</div>
              <div className="flex flex-wrap gap-2">
                {skillNames.length > 0 ? (
                  skillNames.map((name) => (
                    <span key={name} className="rounded-md bg-slate-100 px-2.5 py-1 font-medium text-slate-700">{name}</span>
                  ))
                ) : (
                  <span className="text-slate-400">No skills mapped yet.</span>
                )}
              </div>
            </div>
            <div>
              <div className="mb-1.5 font-semibold text-slate-600">Assigned Service Areas</div>
              <div className="flex flex-wrap gap-2">
                {areaNames.length > 0 ? (
                  areaNames.map((name) => (
                    <span key={name} className="rounded-md bg-navy-50 px-2.5 py-1 font-medium text-navy-800">{name}</span>
                  ))
                ) : (
                  <span className="text-slate-400">No areas mapped yet.</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedId && (
        <ComplaintDetailModal
          complaintId={selectedId}
          mode="technician"
          catalog={catalog}
          technicians={technicians}
          onClose={() => setSelectedId(null)}
          onUpdated={refreshAll}
        />
      )}
      {/* Compact Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Technician mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white lg:hidden"
      >
        {[
          { key: 'jobs', label: 'Jobs', icon: Wrench },
          { key: 'wallet', label: 'Wallet', icon: Wallet },
          { key: 'settlement', label: 'Settle', icon: Banknote },
          { key: 'ratings', label: 'Ratings', icon: Star },
          { key: 'profile', label: 'Profile', icon: UserCheck },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key as typeof tab)}
              className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-navy-900 bg-slate-50' : 'text-slate-500'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
