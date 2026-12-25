import React, { useEffect, useState } from 'react';
import { Star, Download, Check, Plus, Trash2, Search, Send, X, ExternalLink, Copy, Globe } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTime, formatINR, humanStatus } from '../lib/format.ts';
import { getPortalUrl } from '../lib/portalHost.ts';
import { Pagination } from './Pagination.tsx';

interface Props {
  view: 'users-roles' | 'feedback' | 'notifications' | 'audit-logs' | 'reports' | 'settings';
}

interface ReportSummary {
  periodDays: number;
  complaints: { total: number; completed: number; active: number; cancelled: number };
  payments: { totalCollected: number; onlineCollected: number; cashCollected: number; count: number };
  byService: Array<{ serviceId: number; serviceName: string; count: number; revenue: number; technicianShare: number; platformShare: number }>;
  techniciansCount: number;
}

export function AdminSystem({ view }: Props) {
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Users & Roles
  const [users, setUsers] = useState<Array<{ id: number; fullName: string; email: string; roleId: number | null; roleName: string | null; isActive: boolean; lastLoginAt: string }>>([]);
  const [userTotal, setUserTotal] = useState(0);
  const [userPage, setUserPage] = useState(1);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [roles, setRoles] = useState<Array<{ id: number; name: string; code: string; description: string; isSystem?: boolean }>>([]);
  const [permissions, setPermissions] = useState<Array<{ id: number; module: string; action: string; code: string }>>([]);
  const [rolePerms, setRolePerms] = useState<Array<{ roleId: number; permissionId: number; allowed: boolean }>>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [showAddRole, setShowAddRole] = useState(false);
  const [newRoleForm, setNewRoleForm] = useState({ name: '', description: '' });

  // Feedback
  const [feedback, setFeedback] = useState<Array<{ id: number; complaintNumber: string; customerName: string; technicianName: string; rating: number; technicianRating: number; comments: string; createdAt: string }>>([]);
  const [fbTotal, setFbTotal] = useState(0);
  const [fbPage, setFbPage] = useState(1);
  const [fbMinRating, setFbMinRating] = useState('0');
  const [fbSearch, setFbSearch] = useState('');

  // Notifications
  const [notifications, setNotifications] = useState<Array<{ id: number; recipientRole: string; title: string; message: string; isRead: boolean; createdAt: string }>>([]);
  const [notifTotal, setNotifTotal] = useState(0);
  const [notifPage, setNotifPage] = useState(1);
  const [notifRole, setNotifRole] = useState('ALL');
  const [notifRead, setNotifRead] = useState('ALL');
  const [notifSearch, setNotifSearch] = useState('');
  const [showSendNotif, setShowSendNotif] = useState(false);
  const [notifForm, setNotifForm] = useState({ recipientRole: 'TECHNICIAN', title: '', message: '' });

  // Audit Logs
  const [auditLogs, setAuditLogs] = useState<Array<{ id: number; username: string; action: string; module: string; recordId: string; oldValue: unknown; newValue: unknown; createdAt: string }>>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const [auditLimit, setAuditLimit] = useState(25);
  const [auditModule, setAuditModule] = useState('ALL');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditStart, setAuditStart] = useState('');
  const [auditEnd, setAuditEnd] = useState('');
  const [expandedLogId, setExpandedLogId] = useState<number | null>(null);

  // Reports
  const [reportDays, setReportDays] = useState(30);
  const [reportSummary, setReportSummary] = useState<ReportSummary | null>(null);

  // Settings
  const [settings, setSettings] = useState<Array<{ id: number; key: string; value: string; category: string; description: string }>>([]);

  const notify = (text: string, type: 'ok' | 'err' = 'ok') => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3500);
  };

  const loadUsers = async (p = userPage) => {
    const qs = new URLSearchParams({ page: String(p), limit: '20' });
    if (userSearch.trim()) qs.set('search', userSearch.trim());
    if (userRoleFilter) qs.set('roleId', userRoleFilter);
    const res = await authFetch(`/api/users?${qs.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setUsers(j.users ?? []);
      setUserTotal(j.total ?? 0);
    }
  };

  const loadMatrix = async () => {
    const mRes = await authFetch('/api/roles/matrix');
    if (mRes.ok) {
      const m = await mRes.json();
      setRoles(m.roles ?? []);
      setPermissions(m.permissions ?? []);
      setRolePerms(m.rolePermissions ?? []);
      if (!selectedRoleId && m.roles?.[0]) setSelectedRoleId(m.roles[0].id);
    }
  };

  const loadFeedback = async (p = fbPage) => {
    const qs = new URLSearchParams({ page: String(p), limit: '20', minRating: fbMinRating });
    if (fbSearch.trim()) qs.set('search', fbSearch.trim());
    const res = await authFetch(`/api/feedback?${qs.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setFeedback(j.feedback ?? []);
      setFbTotal(j.total ?? 0);
    }
  };

  const loadNotifications = async (p = notifPage) => {
    const qs = new URLSearchParams({ page: String(p), limit: '20', role: notifRole, isRead: notifRead });
    if (notifSearch.trim()) qs.set('search', notifSearch.trim());
    const res = await authFetch(`/api/notifications?${qs.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setNotifications(j.notifications ?? []);
      setNotifTotal(j.total ?? 0);
    }
  };

  const loadAuditLogs = async (p = auditPage) => {
    const qs = new URLSearchParams({ page: String(p), limit: String(auditLimit), module: auditModule });
    if (auditSearch.trim()) qs.set('search', auditSearch.trim());
    if (auditStart) qs.set('startDate', auditStart);
    if (auditEnd) qs.set('endDate', auditEnd);
    const res = await authFetch(`/api/audit-logs?${qs.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setAuditLogs(j.logs ?? []);
      setAuditTotal(j.total ?? 0);
    }
  };

  const loadReportSummary = async (days = reportDays) => {
    const res = await authFetch(`/api/reports/summary?days=${days}`);
    if (res.ok) setReportSummary(await res.json());
  };

  useEffect(() => {
    if (view === 'users-roles') {
      loadUsers();
      loadMatrix();
    } else if (view === 'feedback') loadFeedback();
    else if (view === 'notifications') loadNotifications();
    else if (view === 'audit-logs') loadAuditLogs();
    else if (view === 'reports') loadReportSummary();
    else if (view === 'settings') {
      authFetch('/api/settings')
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => { if (j?.settings) setSettings(j.settings); });
    }
  }, [view]);

  useEffect(() => { if (view === 'users-roles') loadUsers(); }, [userPage, userRoleFilter]);
  useEffect(() => { if (view === 'feedback') loadFeedback(); }, [fbPage, fbMinRating]);
  useEffect(() => { if (view === 'notifications') loadNotifications(); }, [notifPage, notifRole, notifRead]);
  useEffect(() => { if (view === 'audit-logs') loadAuditLogs(); }, [auditPage, auditLimit, auditModule]);
  useEffect(() => { if (view === 'reports') loadReportSummary(reportDays); }, [reportDays]);

  const downloadCsv = async (type: string) => {
    const res = await authFetch(`/api/reports/export/${type}`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aerocool-${type}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const banner = notice && (
    <div className={`rounded-lg border px-4 py-2 text-xs ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
      {notice.text}
    </div>
  );

  // ==================== USERS, ROLES & PERMISSION MATRIX ====================
  if (view === 'users-roles') {
    const modules = Array.from(new Set(permissions.map((p) => p.module)));
    const actions = ['VIEW', 'ADD', 'EDIT', 'DELETE', 'APPROVE', 'EXPORT', 'PAYMENT_MANAGE'];
    const checkedIds = new Set(
      rolePerms.filter((rp) => rp.roleId === selectedRoleId && rp.allowed).map((rp) => rp.permissionId)
    );
    const selectedRole = roles.find((r) => r.id === selectedRoleId);

    const togglePerm = (permId: number) => {
      if (!selectedRoleId) return;
      setRolePerms((prev) => {
        const exists = prev.find((rp) => rp.roleId === selectedRoleId && rp.permissionId === permId);
        if (exists) {
          return prev.filter((rp) => !(rp.roleId === selectedRoleId && rp.permissionId === permId));
        }
        return [...prev, { roleId: selectedRoleId, permissionId: permId, allowed: true }];
      });
    };

    const toggleModuleRow = (mod: string) => {
      if (!selectedRoleId) return;
      const modPerms = permissions.filter((p) => p.module === mod);
      const allChecked = modPerms.every((p) => checkedIds.has(p.id));
      setRolePerms((prev) => {
        const cleaned = prev.filter((rp) => !(rp.roleId === selectedRoleId && modPerms.some((mp) => mp.id === rp.permissionId)));
        if (allChecked) return cleaned;
        return [...cleaned, ...modPerms.map((mp) => ({ roleId: selectedRoleId, permissionId: mp.id, allowed: true }))];
      });
    };

    return (
      <div className="space-y-6">
        {banner}

        {/* Users Table */}
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <h3 className="font-display text-sm font-bold text-slate-900">User Accounts</h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input value={userSearch} onChange={(e) => setUserSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { setUserPage(1); loadUsers(1); } }} placeholder="Search user..." className="w-48 rounded-lg border border-slate-300 pl-8 pr-3 py-1 text-xs" />
              </div>
              <select value={userRoleFilter} onChange={(e) => { setUserRoleFilter(e.target.value); setUserPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs">
                <option value="">All Roles</option>
                {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Last Login</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5 font-medium">{u.fullName}</td>
                    <td className="px-4 py-2.5 text-slate-600">{u.email}</td>
                    <td className="px-4 py-2.5">
                      <select
                        value={u.roleId ?? ''}
                        onChange={async (e) => {
                          await authFetch(`/api/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ roleId: Number(e.target.value) }) });
                          notify('User role updated.');
                          loadUsers();
                        }}
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      >
                        {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        onClick={async () => {
                          await authFetch(`/api/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !u.isActive }) });
                          notify(`User ${u.isActive ? 'deactivated' : 'activated'}.`);
                          loadUsers();
                        }}
                        className={`text-xs font-semibold ${u.isActive ? 'text-emerald-700' : 'text-rose-700'}`}
                      >
                        {u.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 tabular-nums">{formatDateTime(u.lastLoginAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={userPage} limit={20} total={userTotal} onPageChange={setUserPage} label="users" />
        </div>

        {/* Role Management + Permission Matrix */}
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">Role Permission Matrix (14 Modules × 7 Actions)</h3>
              <p className="text-xs text-slate-500">Enforced server-side on Express API endpoints. Click a module name to toggle the full row.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => setShowAddRole(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700">
                <Plus className="h-3.5 w-3.5" /> New Role
              </button>
              <select
                value={selectedRoleId ?? ''}
                onChange={(e) => setSelectedRoleId(Number(e.target.value))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
              >
                {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
              {selectedRole && !selectedRole.isSystem && (
                <button
                  onClick={async () => {
                    const res = await authFetch(`/api/roles/${selectedRole.id}`, { method: 'DELETE' });
                    const j = await res.json().catch(() => ({}));
                    if (!res.ok) { notify(j.error || 'Could not delete role.', 'err'); return; }
                    setSelectedRoleId(roles[0]?.id ?? null);
                    await loadMatrix();
                    notify('Custom role deleted.');
                  }}
                  className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                  title="Delete custom role"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                onClick={async () => {
                  if (!selectedRoleId) return;
                  const res = await authFetch(`/api/roles/${selectedRoleId}/permissions`, {
                    method: 'PUT',
                    body: JSON.stringify({ permissionIds: Array.from(checkedIds) }),
                  });
                  if (res.ok) notify('Role permissions saved to PostgreSQL.');
                  else notify('Failed to save permissions.', 'err');
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white"
              >
                <Check className="h-3.5 w-3.5" /> Save Matrix
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                  <th className="px-4 py-2.5">Module</th>
                  {actions.map((a) => <th key={a} className="px-3 py-2.5 text-center">{humanStatus(a)}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {modules.map((mod) => (
                  <tr key={mod} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <button type="button" onClick={() => toggleModuleRow(mod)} className="font-semibold text-slate-800 hover:text-navy-800 hover:underline">
                        {humanStatus(mod)}
                      </button>
                    </td>
                    {actions.map((act) => {
                      const perm = permissions.find((p) => p.module === mod && p.action === act);
                      return (
                        <td key={act} className="px-3 py-2.5 text-center">
                          {perm ? (
                            <input
                              type="checkbox"
                              checked={checkedIds.has(perm.id)}
                              onChange={() => togglePerm(perm.id)}
                              className="h-3.5 w-3.5 rounded border-slate-300 text-navy-900"
                            />
                          ) : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {showAddRole && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <form onSubmit={async (e) => {
              e.preventDefault();
              const res = await authFetch('/api/roles', { method: 'POST', body: JSON.stringify(newRoleForm) });
              const j = await res.json().catch(() => ({}));
              if (!res.ok) { notify(j.error || 'Could not create role.', 'err'); return; }
              setShowAddRole(false);
              setNewRoleForm({ name: '', description: '' });
              await loadMatrix();
              setSelectedRoleId(j.role?.id ?? null);
              notify('Custom role created.');
            }} className="w-full max-w-sm rounded-xl border bg-white p-6 space-y-3 shadow-xl">
              <div className="flex justify-between"><h3 className="font-display font-bold">Create Custom Role</h3><button type="button" onClick={() => setShowAddRole(false)}><X className="h-4 w-4" /></button></div>
              <input required placeholder="Role Name (e.g. Regional Supervisor)" value={newRoleForm.name} onChange={(e) => setNewRoleForm({ ...newRoleForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <textarea placeholder="Description" value={newRoleForm.description} onChange={(e) => setNewRoleForm({ ...newRoleForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" rows={2} />
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowAddRole(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Create Role</button></div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ==================== FEEDBACK VIEW ====================
  if (view === 'feedback') {
    const avg = feedback.length > 0 ? feedback.reduce((a, f) => a + f.rating, 0) / feedback.length : 0;
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Customer Feedback & Ratings</h2>
            <p className="text-xs text-slate-500">Real service ratings submitted by customers after job completion</p>
          </div>
          {feedback.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs">
              Page Avg: <strong className="text-amber-600 tabular-nums">{avg.toFixed(2)} ★</strong>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={fbSearch} onChange={(e) => setFbSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { setFbPage(1); loadFeedback(1); } }} placeholder="Search comments, complaint, customer, technician..." className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs" />
          </div>
          <select value={fbMinRating} onChange={(e) => { setFbMinRating(e.target.value); setFbPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
            <option value="0">All Ratings</option><option value="5">5 Stars Only</option><option value="4">4+ Stars</option><option value="3">3+ Stars</option>
          </select>
          <button onClick={() => { setFbPage(1); loadFeedback(1); }} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">Filter</button>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                  <th className="px-4 py-3">Complaint</th><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Technician</th><th className="px-4 py-3">Service Rating</th><th className="px-4 py-3">Comments</th><th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {feedback.map((f) => (
                  <tr key={f.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-navy-800">{f.complaintNumber}</td>
                    <td className="px-4 py-3 font-medium">{f.customerName}</td>
                    <td className="px-4 py-3">{f.technicianName}</td>
                    <td className="px-4 py-3"><span className="inline-flex items-center gap-0.5 text-amber-500 font-semibold"><Star className="h-3.5 w-3.5 fill-amber-400" /> {f.rating}.0</span></td>
                    <td className="px-4 py-3 text-slate-700">{f.comments}</td>
                    <td className="px-4 py-3 text-slate-500 tabular-nums">{formatDateTime(f.createdAt)}</td>
                  </tr>
                ))}
                {feedback.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No feedback matches this filter.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination page={fbPage} limit={20} total={fbTotal} onPageChange={setFbPage} label="reviews" />
        </div>
      </div>
    );
  }

  // ==================== NOTIFICATIONS VIEW ====================
  if (view === 'notifications') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-slate-900">Notification Center</h2>
          <div className="flex items-center gap-2">
            <button onClick={() => setShowSendNotif(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white">
              <Send className="h-3.5 w-3.5" /> Broadcast
            </button>
            <button
              onClick={async () => {
                await authFetch('/api/notifications/mark-all-read', { method: 'POST', body: JSON.stringify({ role: 'ADMIN' }) });
                await loadNotifications();
                notify('Admin notifications marked read.');
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Mark Admin Read
            </button>
          </div>
        </div>
        {banner}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={notifSearch} onChange={(e) => setNotifSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { setNotifPage(1); loadNotifications(1); } }} placeholder="Search title or message..." className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs" />
          </div>
          <select value={notifRole} onChange={(e) => { setNotifRole(e.target.value); setNotifPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
            <option value="ALL">All Roles</option><option value="ADMIN">Admin</option><option value="TECHNICIAN">Technician</option><option value="CUSTOMER">Customer</option>
          </select>
          <select value={notifRead} onChange={(e) => { setNotifRead(e.target.value); setNotifPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
            <option value="ALL">All States</option><option value="false">Unread Only</option><option value="true">Read Only</option>
          </select>
          <button onClick={() => { setNotifPage(1); loadNotifications(1); }} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">Filter</button>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="divide-y divide-slate-100">
            {notifications.map((n) => (
              <div key={n.id} className={`flex items-start justify-between gap-4 px-5 py-3.5 ${n.isRead ? 'bg-white' : 'bg-navy-50/40'}`}>
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    {n.title} <span className="ml-2 font-normal text-slate-500">· {humanStatus(n.recipientRole)}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600">{n.message}</div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <div className="text-[11px] text-slate-500 tabular-nums">{formatDateTime(n.createdAt)}</div>
                  {!n.isRead && (
                    <button
                      onClick={async () => {
                        await authFetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
                        loadNotifications();
                      }}
                      className="text-[11px] font-medium text-navy-800 hover:underline"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            ))}
            {notifications.length === 0 && <div className="px-5 py-10 text-center text-xs text-slate-500">No notifications found.</div>}
          </div>
          <Pagination page={notifPage} limit={20} total={notifTotal} onPageChange={setNotifPage} label="notifications" />
        </div>

        {showSendNotif && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <form onSubmit={async (e) => {
              e.preventDefault();
              const res = await authFetch('/api/notifications', { method: 'POST', body: JSON.stringify(notifForm) });
              if (res.ok) {
                setShowSendNotif(false);
                setNotifForm({ recipientRole: 'TECHNICIAN', title: '', message: '' });
                await loadNotifications(1);
                notify('Notification broadcast sent.');
              }
            }} className="w-full max-w-md rounded-xl border bg-white p-6 space-y-3 shadow-xl">
              <div className="flex justify-between"><h3 className="font-display font-bold">Broadcast Notification</h3><button type="button" onClick={() => setShowSendNotif(false)}><X className="h-4 w-4" /></button></div>
              <select value={notifForm.recipientRole} onChange={(e) => setNotifForm({ ...notifForm, recipientRole: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                <option value="TECHNICIAN">All Technicians</option><option value="CUSTOMER">All Customers</option><option value="ADMIN">Admin Team</option>
              </select>
              <input required placeholder="Notification Title" value={notifForm.title} onChange={(e) => setNotifForm({ ...notifForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <textarea required placeholder="Message body" value={notifForm.message} onChange={(e) => setNotifForm({ ...notifForm, message: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" rows={3} />
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowSendNotif(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Send</button></div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ==================== AUDIT LOGS VIEW ====================
  if (view === 'audit-logs') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Immutable Audit Trail</h2>
          <p className="text-xs text-slate-500">Append-only log of operational, security, and financial changes. Click any row to inspect payload.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={auditSearch} onChange={(e) => setAuditSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { setAuditPage(1); loadAuditLogs(1); } }} placeholder="Search user, action, or record ID..." className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs" />
          </div>
          <select value={auditModule} onChange={(e) => { setAuditModule(e.target.value); setAuditPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
            <option value="ALL">All Modules</option>
            {['COMPLAINTS', 'CUSTOMERS', 'TECHNICIANS', 'MASTERS', 'PAYMENTS', 'WALLETS', 'PENALTIES', 'SETTLEMENTS', 'USERS_ROLES', 'NOTIFICATIONS', 'SETTINGS'].map((m) => (
              <option key={m} value={m}>{humanStatus(m)}</option>
            ))}
          </select>
          <input type="date" value={auditStart} onChange={(e) => setAuditStart(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
          <input type="date" value={auditEnd} onChange={(e) => setAuditEnd(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
          <button onClick={() => { setAuditPage(1); loadAuditLogs(1); }} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">Filter</button>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                  <th className="px-4 py-2.5">Timestamp</th><th className="px-4 py-2.5">User</th><th className="px-4 py-2.5">Module</th><th className="px-4 py-2.5">Action</th><th className="px-4 py-2.5">Record ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((l) => (
                  <React.Fragment key={l.id}>
                    <tr onClick={() => setExpandedLogId(expandedLogId === l.id ? null : l.id)} className="cursor-pointer hover:bg-slate-50">
                      <td className="px-4 py-2.5 text-slate-500 tabular-nums">{formatDateTime(l.createdAt)}</td>
                      <td className="px-4 py-2.5 font-medium">{l.username}</td>
                      <td className="px-4 py-2.5 text-slate-600">{humanStatus(l.module)}</td>
                      <td className="px-4 py-2.5 font-mono text-navy-800">{l.action}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">{l.recordId || '—'}</td>
                    </tr>
                    {expandedLogId === l.id && (
                      <tr className="bg-slate-50">
                        <td colSpan={5} className="px-4 py-3 text-[11px] font-mono text-slate-700 whitespace-pre-wrap">
                          {JSON.stringify({ oldValue: l.oldValue, newValue: l.newValue }, null, 2)}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
                {auditLogs.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">No audit records match this filter.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination page={auditPage} limit={auditLimit} total={auditTotal} onPageChange={setAuditPage} onLimitChange={(l) => { setAuditLimit(l); setAuditPage(1); }} label="audit events" />
        </div>
      </div>
    );
  }

  // ==================== REPORTS & EXPORTS VIEW ====================
  if (view === 'reports') {
    const cards = [
      { key: 'complaints', title: 'Complaint Operations Report', desc: 'All complaints with customer, service type, status, payment state, and commission split.' },
      { key: 'payments', title: 'Payment & Collection Report', desc: 'Complete online, UPI, and cash payment records with verification status and references.' },
      { key: 'wallet-ledger', title: 'Technician Wallet Ledger Report', desc: 'Full double-entry credit, debit, commission, penalty, and settlement history.' },
    ];
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Reports & Analytics</h2>
            <p className="text-xs text-slate-500">Live PostgreSQL summary metrics and downloadable CSV reports.</p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {[7, 30, 90, 365].map((d) => (
              <button key={d} onClick={() => setReportDays(d)} className={`rounded-md px-3 py-1 text-xs font-medium ${reportDays === d ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600'}`}>
                {d === 365 ? '1 Year' : `${d}d`}
              </button>
            ))}
          </div>
        </div>

        {reportSummary && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Period Complaints</div><div className="mt-1 font-display text-xl font-bold tabular-nums text-navy-900">{reportSummary.complaints.total}</div><div className="text-[11px] text-slate-500">{reportSummary.complaints.completed} completed · {reportSummary.complaints.active} active</div></div>
              <div className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Total Collected</div><div className="mt-1 font-display text-xl font-bold tabular-nums text-emerald-700">{formatINR(reportSummary.payments.totalCollected)}</div><div className="text-[11px] text-slate-500">{reportSummary.payments.count} transactions</div></div>
              <div className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Online Collection</div><div className="mt-1 font-display text-xl font-bold tabular-nums text-navy-800">{formatINR(reportSummary.payments.onlineCollected)}</div></div>
              <div className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Cash Collection</div><div className="mt-1 font-display text-xl font-bold tabular-nums text-amber-700">{formatINR(reportSummary.payments.cashCollected)}</div></div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-3"><h3 className="font-display text-sm font-bold text-slate-900">Service-wise Revenue Breakdown</h3></div>
              <table className="w-full text-left text-xs">
                <thead><tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500"><th className="px-4 py-2.5">Service Type</th><th className="px-4 py-2.5 text-right">Jobs</th><th className="px-4 py-2.5 text-right">Customer Revenue</th><th className="px-4 py-2.5 text-right">Technician Share</th><th className="px-4 py-2.5 text-right">Platform Margin</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {reportSummary.byService.map((s) => (
                    <tr key={s.serviceId}>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{s.serviceName}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{s.count}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold">{formatINR(s.revenue)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">{formatINR(s.technicianShare)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-navy-800">{formatINR(s.platformShare)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {cards.map((c) => (
            <div key={c.key} className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">{c.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{c.desc}</p>
              </div>
              <button onClick={() => downloadCsv(c.key)} className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800">
                <Download className="h-3.5 w-3.5" /> Download CSV
              </button>
            </div>
          ))}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">Swagger & OpenAPI 3.0 Documentation</h3>
            <p className="mt-1 text-xs text-slate-600">Interactive API explorer and JSON schema ready for Flutter Android and iOS clients.</p>
          </div>
          <div className="flex items-center gap-2">
            <a href="/api/docs" target="_blank" rel="noreferrer" className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 whitespace-nowrap">Open Swagger Explorer</a>
            <a href="/api/openapi.json" target="_blank" rel="noreferrer" className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50 whitespace-nowrap">OpenAPI JSON</a>
          </div>
        </div>
      </div>
    );
  }

  // ==================== SETTINGS & BACKUP VIEW ====================
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Application Settings & Backup</h2>
          <p className="text-xs text-slate-500">Configure auto-assignment timeout, cancellation policies, and invoice details.</p>
        </div>
        <button
          onClick={async () => {
            const res = await authFetch('/api/settings', {
              method: 'PUT',
              body: JSON.stringify({ updates: settings.map((s) => ({ key: s.key, value: s.value })) }),
            });
            if (res.ok) notify('Settings saved successfully.');
            else notify('Failed to save settings.', 'err');
          }}
          className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Save Settings
        </button>
      </div>
      {banner}
      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
        {settings.map((s) => (
          <div key={s.key} className="grid grid-cols-1 gap-3 px-5 py-3.5 md:grid-cols-12 md:items-center">
            <div className="md:col-span-6">
              <div className="text-xs font-semibold text-slate-900">{humanStatus(s.key)}</div>
              <div className="text-[11px] text-slate-500">{s.description}</div>
            </div>
            <div className="md:col-span-6">
              <input
                value={s.value}
                onChange={(e) => setSettings((prev) => prev.map((x) => (x.key === s.key ? { ...x, value: e.target.value } : x)))}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-start gap-2.5">
          <Globe className="mt-0.5 h-4 w-4 text-navy-800 shrink-0" />
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">Portal URLs & Subdomain Routing</h3>
            <p className="text-xs text-slate-500">
              Each interface is isolated by URL. On a custom domain, point CNAME records for <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">customer</code>, <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">technician</code>, and <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">admin</code> to this app and it automatically switches to subdomain routing.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {(
            [
              { key: 'customer', label: 'Customer Site', desc: 'Booking, tracking & invoices', sub: 'customer.yourdomain.com' },
              { key: 'technician', label: 'Partner / Technician App', desc: 'Jobs, route ETA & wallet', sub: 'technician.yourdomain.com' },
              { key: 'admin', label: 'Admin ERP Console', desc: 'Dispatch, finance & RBAC', sub: 'admin.yourdomain.com' },
            ] as const
          ).map((item) => {
            const url = getPortalUrl(item.key);
            return (
              <div key={item.key} className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div>
                  <div className="text-xs font-semibold text-slate-900">{item.label}</div>
                  <div className="text-[11px] text-slate-500">{item.desc}</div>
                  <div className="mt-2 break-all rounded bg-white px-2 py-1 font-mono text-[10px] text-slate-700 border border-slate-200">
                    {url}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400">Custom subdomain: {item.sub}</div>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(url);
                      notify(`${item.label} URL copied.`);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </button>
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded bg-navy-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-navy-800"
                  >
                    Open <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <div>
          <h3 className="font-display text-sm font-bold text-slate-900">Data Backup Exports</h3>
          <p className="text-xs text-slate-500">Download full operational, payment, and ledger snapshots directly from PostgreSQL.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => downloadCsv('complaints')} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="h-3.5 w-3.5" /> Backup Complaints CSV
          </button>
          <button onClick={() => downloadCsv('payments')} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="h-3.5 w-3.5" /> Backup Payments CSV
          </button>
          <button onClick={() => downloadCsv('wallet-ledger')} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="h-3.5 w-3.5" /> Backup Wallet Ledger CSV
          </button>
        </div>
      </div>
    </div>
  );
}
