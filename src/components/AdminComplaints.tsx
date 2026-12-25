import React, { useEffect, useState } from 'react';
import { Plus, Search, Zap, Eye, X, Clock, UserPlus, Map as MapIcon, List } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatINR, humanStatus, statusTextColor, formatShortDate } from '../lib/format.ts';
import type { ComplaintItem, CatalogData, TechnicianItem } from '../types/erp.ts';
import { ComplaintDetailModal } from './ComplaintDetailModal.tsx';
import { Pagination } from './Pagination.tsx';
import { GoogleAddressInput } from './GoogleAddressInput.tsx';
import { AdminServiceMapView } from './AdminServiceMapView.tsx';

interface Props {
  catalog: CatalogData | null;
  technicians: TechnicianItem[];
  initialFilter?: string;
}

const STATUS_TABS = [
  { key: 'ALL', label: 'All' },
  { key: 'NEW', label: 'New' },
  { key: 'PENDING_ASSIGNMENT', label: 'Pending' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

export function AdminComplaints({ catalog, technicians, initialFilter = 'ALL' }: Props) {
  const [rows, setRows] = useState<ComplaintItem[]>([]);
  const [customersList, setCustomersList] = useState<Array<{ id: number; fullName: string; mobile: string; defaultAddress: string }>>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [status, setStatus] = useState(initialFilter);
  const [search, setSearch] = useState('');
  const [serviceTypeFilter, setServiceTypeFilter] = useState('');
  const [serviceAreaFilter, setServiceAreaFilter] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('ALL');
  const [techFilter, setTechFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [assignTarget, setAssignTarget] = useState<ComplaintItem | null>(null);
  const [manualTechId, setManualTechId] = useState('');

  // Create form state
  const [customerId, setCustomerId] = useState('');
  const [serviceTypeId, setServiceTypeId] = useState('');
  const [acTypeId, setAcTypeId] = useState('');
  const [acBrandId, setAcBrandId] = useState('');
  const [serviceAreaId, setServiceAreaId] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [addrCoords, setAddrCoords] = useState<{ lat: number | null; lng: number | null; city: string; pincode: string }>({
    lat: null,
    lng: null,
    city: '',
    pincode: '',
  });
  const [viewMode, setViewMode] = useState<'table' | 'map'>('table');
  const [description, setDescription] = useState('');
  const [preferredDate, setPreferredDate] = useState(new Date().toISOString().slice(0, 10));
  const [preferredTime, setPreferredTime] = useState('11:00 AM - 01:00 PM');
  const [autoAssign, setAutoAssign] = useState(true);
  const [formMsg, setFormMsg] = useState('');

  const showNotice = (text: string, type: 'ok' | 'err' = 'ok') => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const loadComplaints = async (overridePage?: number) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        status,
        page: String(overridePage ?? page),
        limit: String(limit),
      });
      if (search.trim()) qs.set('search', search.trim());
      if (serviceTypeFilter) qs.set('serviceTypeId', serviceTypeFilter);
      if (serviceAreaFilter) qs.set('serviceAreaId', serviceAreaFilter);
      if (paymentStatusFilter !== 'ALL') qs.set('paymentStatus', paymentStatusFilter);
      if (techFilter) qs.set('technicianId', techFilter);
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);

      const res = await authFetch(`/api/complaints?${qs.toString()}`);
      if (res.ok) {
        const j = await res.json();
        setRows(j.complaints ?? []);
        setTotal(j.total ?? 0);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setStatus(initialFilter);
    setPage(1);
  }, [initialFilter]);

  useEffect(() => {
    loadComplaints();
  }, [status, page, limit, serviceTypeFilter, serviceAreaFilter, paymentStatusFilter, techFilter]);

  useEffect(() => {
    authFetch('/api/customers?limit=100')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.customers) setCustomersList(j.customers);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (catalog) {
      if (!serviceTypeId && catalog.services[0]) setServiceTypeId(String(catalog.services[0].id));
      if (!acTypeId && catalog.acTypes[0]) setAcTypeId(String(catalog.acTypes[0].id));
      if (!acBrandId && catalog.brands[0]) setAcBrandId(String(catalog.brands[0].id));
      if (!serviceAreaId && catalog.serviceAreas[0]) setServiceAreaId(String(catalog.serviceAreas[0].id));
    }
  }, [catalog]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormMsg('');
    const res = await authFetch('/api/complaints', {
      method: 'POST',
      body: JSON.stringify({
        customerId: customerId ? Number(customerId) : undefined,
        serviceTypeId: Number(serviceTypeId),
        acTypeId: Number(acTypeId),
        acBrandId: Number(acBrandId),
        serviceAreaId: serviceAreaId ? Number(serviceAreaId) : null,
        mobileSnapshot: mobile,
        addressSnapshot: address,
        latitude: addrCoords.lat,
        longitude: addrCoords.lng,
        city: addrCoords.city || undefined,
        pincode: addrCoords.pincode || undefined,
        description,
        preferredDate,
        preferredTime,
        autoAssign,
      }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFormMsg(j.error || 'Could not create complaint.');
      return;
    }
    setShowCreate(false);
    setCustomerId('');
    setMobile('');
    setAddress('');
    setAddrCoords({ lat: null, lng: null, city: '', pincode: '' });
    setDescription('');
    setPage(1);
    await loadComplaints(1);
    showNotice(`Complaint ${j.complaint?.complaintNumber ?? ''} created.`);
  };

  const quickAutoAssign = async (id: number) => {
    const res = await authFetch(`/api/complaints/${id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ mode: 'AUTO' }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.assigned) {
      showNotice(`Auto-assigned to ${j.technician?.fullName ?? 'technician'}.`);
    } else {
      showNotice(j.reason || j.error || 'No eligible technician found.', 'err');
    }
    await loadComplaints();
  };

  const handleManualAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget || !manualTechId) return;
    const res = await authFetch(`/api/complaints/${assignTarget.id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ mode: 'MANUAL', technicianId: Number(manualTechId) }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice(j.error || 'Manual assignment failed.', 'err');
      return;
    }
    showNotice(`${assignTarget.complaintNumber} assigned to ${j.technician?.fullName ?? 'technician'}.`);
    setAssignTarget(null);
    setManualTechId('');
    await loadComplaints();
  };

  const handleTimeoutSweep = async () => {
    const res = await authFetch('/api/complaints/process-timeouts', { method: 'POST' });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice(j.error || 'Timeout sweep failed.', 'err');
      return;
    }
    showNotice(`Timeout sweep complete: ${j.processed ?? 0} expired, ${j.reassigned ?? 0} reassigned, ${j.escalated ?? 0} escalated.`);
    await loadComplaints();
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div
          className={`rounded-lg border px-4 py-2 text-xs ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Primary Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {STATUS_TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => {
                setStatus(t.key);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                status === t.key ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-medium ${viewMode === 'table' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}
            >
              <List className="h-3.5 w-3.5" /> Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-medium ${viewMode === 'map' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}
            >
              <MapIcon className="h-3.5 w-3.5" /> Dispatch Map
            </button>
          </div>
          <button
            onClick={handleTimeoutSweep}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Clock className="h-3.5 w-3.5" />
            Sweep Timeouts
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            New Complaint
          </button>
        </div>
      </div>

      {/* Advanced Filters Row */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setPage(1);
                loadComplaints(1);
              }
            }}
            placeholder="Search complaint no., customer, mobile..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs focus:border-navy-700 focus:outline-none"
          />
        </div>
        <select
          value={serviceTypeFilter}
          onChange={(e) => { setServiceTypeFilter(e.target.value); setPage(1); }}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">All Services</option>
          {catalog?.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select
          value={serviceAreaFilter}
          onChange={(e) => { setServiceAreaFilter(e.target.value); setPage(1); }}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">All Areas</option>
          {catalog?.serviceAreas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select
          value={techFilter}
          onChange={(e) => { setTechFilter(e.target.value); setPage(1); }}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">All Technicians</option>
          {technicians.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
        </select>
        <select
          value={paymentStatusFilter}
          onChange={(e) => { setPaymentStatusFilter(e.target.value); setPage(1); }}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="ALL">All Payments</option>
          <option value="PENDING">Pending</option>
          <option value="PAID">Paid</option>
          <option value="VERIFIED">Verified</option>
          <option value="REFUNDED">Refunded</option>
        </select>
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
          aria-label="From date"
        />
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
          aria-label="To date"
        />
        <button
          onClick={() => { setPage(1); loadComplaints(1); }}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
        >
          Filter
        </button>
        {(search || serviceTypeFilter || serviceAreaFilter || paymentStatusFilter !== 'ALL' || techFilter || startDate || endDate) && (
          <button
            onClick={() => {
              setSearch('');
              setServiceTypeFilter('');
              setServiceAreaFilter('');
              setPaymentStatusFilter('ALL');
              setTechFilter('');
              setStartDate('');
              setEndDate('');
              setPage(1);
              setTimeout(() => loadComplaints(1), 0);
            }}
            className="text-xs text-slate-500 hover:text-slate-800"
          >
            Clear
          </button>
        )}
      </div>

      {/* Dispatch Map View */}
      {viewMode === 'map' && (
        <AdminServiceMapView
          complaints={rows}
          technicians={technicians}
          onSelectComplaint={(id) => setSelectedId(id)}
          heightClass="h-[480px]"
        />
      )}

      {/* Data Table */}
      <div className={`${viewMode === 'map' ? 'hidden' : ''} rounded-lg border border-slate-200 bg-white overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                <th className="px-4 py-3">Complaint No.</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Service & Unit</th>
                <th className="px-4 py-3">Technician</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-500">
                    Loading complaints...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                    No complaints match the current filter.
                  </td>
                </tr>
              ) : (
                rows.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setSelectedId(c.id)}
                        className="font-mono text-xs font-semibold text-navy-800 hover:underline"
                      >
                        {c.complaintNumber}
                      </button>
                      <div className="text-[11px] text-slate-500 tabular-nums">{formatShortDate(c.preferredDate)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-semibold text-slate-900">{c.customerName}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">{c.mobile}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-medium text-slate-900">{c.serviceTypeName}</div>
                      <div className="text-[11px] text-slate-500">
                        {c.acBrandName} · {c.acTypeName} {c.serviceAreaName ? `· ${c.serviceAreaName}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {c.technicianName || <span className="text-amber-700 font-medium">Unassigned</span>}
                    </td>
                    <td className={`px-4 py-3 text-xs font-semibold ${statusTextColor(c.status)}`}>
                      {humanStatus(c.status)}
                    </td>
                    <td className={`px-4 py-3 text-xs font-medium ${statusTextColor(c.paymentStatus)}`}>
                      {humanStatus(c.paymentStatus)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-xs text-slate-900">
                      {formatINR(c.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {!['COMPLETED', 'CANCELLED'].includes(c.status) && (
                          <>
                            <button
                              onClick={() => quickAutoAssign(c.id)}
                              title="Run auto assignment"
                              className="inline-flex items-center gap-1 rounded border border-navy-200 bg-navy-50 px-2 py-1 text-[11px] font-semibold text-navy-800 hover:bg-navy-100"
                            >
                              <Zap className="h-3 w-3" />
                              Auto
                            </button>
                            <button
                              onClick={() => {
                                setAssignTarget(c);
                                setManualTechId(c.assignedTechnicianId ? String(c.assignedTechnicianId) : '');
                              }}
                              title="Manually assign technician"
                              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                            >
                              <UserPlus className="h-3 w-3" />
                              Assign
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => setSelectedId(c.id)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Eye className="h-3 w-3" />
                          View
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          limit={limit}
          total={total}
          onPageChange={setPage}
          onLimitChange={(l) => { setLimit(l); setPage(1); }}
          label="complaints"
        />
      </div>

      {/* Create Complaint Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <form onSubmit={handleCreate} className="my-auto w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">Create Service Complaint</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            {formMsg && <div className="rounded bg-rose-50 px-3 py-2 text-xs text-rose-700">{formMsg}</div>}
            <div className="text-xs">
              <label className="mb-1 block font-medium text-slate-600">Select Existing Customer (Optional)</label>
              <select
                value={customerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCustomerId(id);
                  const found = customersList.find((cu) => String(cu.id) === id);
                  if (found) {
                    setMobile(found.mobile);
                    setAddress(found.defaultAddress || address);
                  }
                }}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
              >
                <option value="">Use admin / current profile</option>
                {customersList.map((cu) => (
                  <option key={cu.id} value={cu.id}>
                    {cu.fullName} ({cu.mobile})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-600">Service Type</label>
                <select value={serviceTypeId} onChange={(e) => setServiceTypeId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-2">
                  {catalog?.services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatINR(s.customerCharge)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Service Area</label>
                <select value={serviceAreaId} onChange={(e) => setServiceAreaId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-2">
                  {catalog?.serviceAreas.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">AC Type</label>
                <select value={acTypeId} onChange={(e) => setAcTypeId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-2">
                  {catalog?.acTypes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">AC Brand</label>
                <select value={acBrandId} onChange={(e) => setAcBrandId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-2">
                  {catalog?.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Customer Mobile</label>
                <input required value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="9876543210" className="w-full rounded-lg border border-slate-300 px-2.5 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Preferred Date</label>
                <input required type="date" value={preferredDate} onChange={(e) => setPreferredDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-2" />
              </div>
            </div>
            <div className="text-xs">
              <label className="mb-1 block font-medium text-slate-600">Time Slot</label>
              <select value={preferredTime} onChange={(e) => setPreferredTime(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-2">
                <option>09:00 AM - 11:00 AM</option>
                <option>11:00 AM - 01:00 PM</option>
                <option>02:00 PM - 04:00 PM</option>
                <option>04:00 PM - 06:00 PM</option>
                <option>06:00 PM - 08:00 PM</option>
              </select>
            </div>
            <div className="text-xs">
              <label className="mb-1 block font-medium text-slate-600">Complete Address (Google Autocomplete)</label>
              <GoogleAddressInput
                required
                compact
                allowGps
                allowMapPicker
                showCoordinates
                value={address}
                onChange={setAddress}
                initialLat={addrCoords.lat}
                initialLng={addrCoords.lng}
                placeholder="Search flat, building, landmark, or city..."
                onSelectAddress={(parsed) => {
                  setAddrCoords({
                    lat: parsed.lat,
                    lng: parsed.lng,
                    city: parsed.city,
                    pincode: parsed.pincode,
                  });
                  const areas = catalog?.serviceAreas ?? [];
                  const match =
                    (parsed.pincode && areas.find((a) => a.pincodePrefix && parsed.pincode.startsWith(a.pincodePrefix))) ||
                    areas.find((a) => parsed.formattedAddress.toLowerCase().includes(a.name.toLowerCase())) ||
                    (parsed.city && areas.find((a) => a.city.toLowerCase() === parsed.city.toLowerCase()));
                  if (match) setServiceAreaId(String(match.id));
                }}
              />
            </div>
            <div className="text-xs">
              <label className="mb-1 block font-medium text-slate-600">Problem Description</label>
              <textarea required rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the cooling issue or service required" className="w-full rounded-lg border border-slate-300 px-2.5 py-2" />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={autoAssign} onChange={(e) => setAutoAssign(e.target.checked)} />
              Automatically assign the best eligible technician
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreate(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800">
                Create Complaint
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manual Assign Modal */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleManualAssign} className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">Assign Technician</h3>
              <button type="button" onClick={() => setAssignTarget(null)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <p className="text-xs text-slate-600">
              Select a technician for <strong className="font-mono text-navy-900">{assignTarget.complaintNumber}</strong> ({assignTarget.serviceTypeName}).
            </p>
            <select
              required
              value={manualTechId}
              onChange={(e) => setManualTechId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Select technician...</option>
              {technicians.filter((t) => t.isActive && t.isVerified).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName} · {humanStatus(t.status)} ({t.activeJobs}/{t.maxActiveJobs} jobs, {Number(t.avgRating).toFixed(1)}★)
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssignTarget(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs">Cancel</button>
              <button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Assign Job</button>
            </div>
          </form>
        </div>
      )}

      {selectedId && (
        <ComplaintDetailModal
          complaintId={selectedId}
          mode="admin"
          catalog={catalog}
          technicians={technicians}
          onClose={() => setSelectedId(null)}
          onUpdated={loadComplaints}
        />
      )}
    </div>
  );
}
