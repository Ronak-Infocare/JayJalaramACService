import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  Legend,
} from 'recharts';
import { Download, RefreshCw } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatINR, humanStatus, statusTextColor } from '../lib/format.ts';
import type { DashboardData } from '../types/erp.ts';

const DATE_RANGES = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'this_week', label: 'This Week' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'all', label: 'Last 30 Days' },
];

const CHART_COLORS = ['#0f2447', '#15803d', '#d97706', '#225194', '#64748b', '#dc2626'];

export function AdminDashboard() {
  const [range, setRange] = useState('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchDashboard = async (selectedRange: string) => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ range: selectedRange });
      if (selectedRange === 'custom') {
        if (!customStart || !customEnd) {
          setError('Please select both start and end dates for custom range.');
          setLoading(false);
          return;
        }
        qs.set('start', customStart);
        qs.set('end', customEnd);
      }
      const res = await authFetch(`/api/dashboard?${qs.toString()}`);
      if (!res.ok) throw new Error('Unable to load dashboard metrics.');
      setData(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (range !== 'custom') fetchDashboard(range);
  }, [range]);

  const exportCsv = async (type: string) => {
    const res = await authFetch(`/api/dashboard/export/${type}`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aerocool-${type}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const k = data?.kpis;

  const kpiItems = k
    ? [
        { label: 'Total Complaints', value: k.totalComplaints, tone: 'text-slate-900' },
        { label: "Today's Complaints", value: k.todaysComplaints, tone: 'text-navy-800' },
        { label: 'Pending Assignment', value: k.pendingComplaints, tone: 'text-amber-700' },
        { label: 'Active Complaints', value: k.activeComplaints, tone: 'text-navy-700' },
        { label: 'Completed Jobs', value: k.completedComplaints, tone: 'text-emerald-700' },
        { label: 'Cancelled Jobs', value: k.cancelledComplaints, tone: 'text-rose-700' },
        { label: 'Total Collection', value: formatINR(k.totalCollection), tone: 'text-emerald-700' },
        { label: 'Online Payments', value: formatINR(k.onlinePayments), tone: 'text-navy-800' },
        { label: 'Cash Payments', value: formatINR(k.cashPayments), tone: 'text-slate-900' },
        { label: 'Pending Payments', value: formatINR(k.pendingPayments), tone: 'text-amber-700' },
        { label: 'Technician Wallets', value: formatINR(k.totalWalletBalance), tone: 'text-slate-900' },
        { label: 'Available Techs', value: k.availableTechnicians, tone: 'text-emerald-700' },
        { label: 'Assigned Techs', value: k.assignedTechnicians, tone: 'text-navy-800' },
        { label: 'Technician Penalties', value: formatINR(k.technicianPenaltiesTotal), tone: 'text-rose-700' },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {DATE_RANGES.map((d) => (
            <button
              key={d.key}
              onClick={() => setRange(d.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                range === d.key ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            aria-label="Start date"
          />
          <input
            type="date"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            aria-label="End date"
          />
          <button
            onClick={() => {
              setRange('custom');
              fetchDashboard('custom');
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Apply Range
          </button>
          <button
            onClick={() => fetchDashboard(range)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            title="Refresh live data"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => exportCsv('complaints')}
            className="flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-navy-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}

      {loading && !data ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-7">
          {Array.from({ length: 14 }).map((_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-lg border border-slate-200 bg-white" />
          ))}
        </div>
      ) : (
        <>
          {/* 14-Metric Live PostgreSQL KPI Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
            {kpiItems.map((item) => (
              <div key={item.label} className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="text-[11px] font-medium text-slate-500">{item.label}</div>
                <div className={`mt-2 font-display text-lg font-bold tabular-nums ${item.tone}`}>
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          {/* Row 1: Daily Complaints & Revenue Overview */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="font-display text-sm font-bold text-slate-900">Revenue Overview</h3>
              <p className="mb-4 text-xs text-slate-500">Daily complaint revenue vs. online and cash collection</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data?.charts.dailySeries ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip formatter={(val) => formatINR(Number(val))} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Area type="monotone" dataKey="revenue" stroke="#0f2447" fill="#dce6f5" name="Revenue" />
                    <Area type="monotone" dataKey="online" stroke="#15803d" fill="#dcfce7" name="Online" />
                    <Area type="monotone" dataKey="cash" stroke="#d97706" fill="#fef3c7" name="Cash" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="font-display text-sm font-bold text-slate-900">Daily Complaints</h3>
              <p className="mb-4 text-xs text-slate-500">New service complaints booked per day</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.charts.dailySeries ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Bar dataKey="complaints" fill="#225194" name="Complaints" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Row 2: Monthly Complaints + Online vs Cash */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2">
              <h3 className="font-display text-sm font-bold text-slate-900">Monthly Complaints</h3>
              <p className="mb-4 text-xs text-slate-500">12-month rolling total vs completed complaints</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.charts.monthlySeries ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="complaints" fill="#0f2447" name="Total Complaints" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="completed" fill="#15803d" name="Completed" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="font-display text-sm font-bold text-slate-900">Online vs Cash Collection</h3>
              <p className="mb-4 text-xs text-slate-500">Verified & collected payment split</p>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data?.charts.paymentSplit ?? []}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={2}
                    >
                      {(data?.charts.paymentSplit ?? []).map((_, idx) => (
                        <Cell key={idx} fill={idx === 0 ? '#0f2447' : '#d97706'} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => formatINR(Number(val))} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex items-center justify-around border-t border-slate-100 pt-3 text-xs">
                <div>
                  <span className="text-slate-500">Online</span>
                  <div className="font-semibold text-navy-900 tabular-nums">{formatINR(k?.onlinePayments)}</div>
                </div>
                <div>
                  <span className="text-slate-500">Cash</span>
                  <div className="font-semibold text-amber-700 tabular-nums">{formatINR(k?.cashPayments)}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Row 3: Service-wise Revenue + Status Distribution */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="font-display text-sm font-bold text-slate-900">Service-wise Revenue</h3>
              <p className="mb-4 text-xs text-slate-500">Technician share vs platform margin per service type</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.charts.serviceRevenue ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip formatter={(val) => formatINR(Number(val))} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="technician" fill="#15803d" name="Technician Payout" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="platform" fill="#0f2447" name="Platform Margin" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="font-display text-sm font-bold text-slate-900">Complaint Status Distribution</h3>
              <p className="mb-4 text-xs text-slate-500">Current operational volume by lifecycle stage</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.charts.statusDistribution ?? []} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis dataKey="name" type="category" width={135} tick={{ fontSize: 10, fill: '#475569' }} />
                    <Tooltip />
                    <Bar dataKey="value" fill="#225194" name="Complaints" radius={[0, 4, 4, 0]}>
                      {(data?.charts.statusDistribution ?? []).map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Row 4: Technician-wise Earnings Chart + Technician Performance Chart */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="font-display text-sm font-bold text-slate-900">Technician-wise Earnings</h3>
              <p className="mb-4 text-xs text-slate-500">Total commission earned and current wallet balance</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.charts.techPerformance ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip formatter={(val) => formatINR(Number(val))} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="earnings" fill="#15803d" name="Commission Earned" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="walletBalance" fill="#0f2447" name="Wallet Balance" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="font-display text-sm font-bold text-slate-900">Technician Performance</h3>
              <p className="mb-4 text-xs text-slate-500">Assigned vs completed complaints per technician</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.charts.techPerformance ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="totalAssigned" fill="#64748b" name="Assigned" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="completed" fill="#15803d" name="Completed" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Technician Performance & Earnings Table */}
          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">Technician Performance Summary</h3>
                <p className="text-xs text-slate-500">Real-time completion count, commission earned, wallet balance, and average rating</p>
              </div>
              <div className="text-xs text-slate-600">
                Cash Pending Settlement: <strong className="tabular-nums text-amber-700">{formatINR(k?.totalCashInHand)}</strong>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                    <th className="px-5 py-3">Technician</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Assigned</th>
                    <th className="px-5 py-3 text-right">Completed</th>
                    <th className="px-5 py-3 text-right">Total Commission</th>
                    <th className="px-5 py-3 text-right">Wallet Balance</th>
                    <th className="px-5 py-3 text-right">Avg Rating</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.charts.techPerformance ?? []).map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{t.name}</div>
                        <div className="text-xs text-slate-500 font-mono">{t.employeeCode}</div>
                      </td>
                      <td className={`px-5 py-3 text-xs font-semibold ${statusTextColor(t.status)}`}>
                        {humanStatus(t.status)}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-slate-700">{t.totalAssigned}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-emerald-700 font-medium">{t.completed}</td>
                      <td className="px-5 py-3 text-right tabular-nums font-medium text-slate-900">{formatINR(t.earnings)}</td>
                      <td className="px-5 py-3 text-right tabular-nums font-semibold text-navy-900">{formatINR(t.walletBalance)}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-amber-700 font-medium">{t.rating.toFixed(2)} ★</td>
                    </tr>
                  ))}
                  {(data?.charts.techPerformance ?? []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-xs text-slate-500">
                        No technician performance data available for this range.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
