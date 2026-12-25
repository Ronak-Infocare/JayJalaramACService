import React, { useEffect, useState } from 'react';
import { Plus, CheckCircle2, X, Pencil, Trash2, Search, Settings2, Map as MapIcon, List } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatINR, humanStatus, statusTextColor } from '../lib/format.ts';
import type { CatalogData, TechnicianItem, ServiceType, AcBrand, AcType, ServiceArea, SparePart } from '../types/erp.ts';
import { Pagination } from './Pagination.tsx';
import { GoogleAddressInput } from './GoogleAddressInput.tsx';
import { AdminServiceMapView } from './AdminServiceMapView.tsx';

interface Props {
  view: 'customers' | 'technicians' | 'free-technicians' | 'masters';
  catalog: CatalogData | null;
  technicians: TechnicianItem[];
  onRefresh: () => void;
}

interface CustomerRow {
  id: number;
  customerCode: string;
  fullName: string;
  mobile: string;
  email: string;
  defaultAddress: string;
  serviceAreaId: number | null;
  serviceAreaName: string | null;
  isActive: boolean;
}

interface CommissionRuleRow {
  id: number;
  name: string;
  scope: 'SERVICE' | 'TECHNICIAN' | 'AREA';
  calcType: 'FIXED' | 'PERCENTAGE';
  technicianValue: string;
  priority: number;
  isActive?: boolean;
}

interface PenaltyRuleRow {
  id: number;
  code: string;
  name: string;
  penaltyType: 'REJECTION' | 'LATE_ARRIVAL' | 'CUSTOMER_COMPLAINT' | 'CANCELLATION' | 'SETTLEMENT_DELAY' | 'MANUAL';
  calcType: 'FIXED' | 'PERCENTAGE';
  amount: string;
  requiresApproval?: boolean;
  conditionNotes: string;
  isActive?: boolean;
}

export function AdminOperations({ view, catalog, technicians, onRefresh }: Props) {
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [custTotal, setCustTotal] = useState(0);
  const [custPage, setCustPage] = useState(1);
  const [custLimit, setCustLimit] = useState(20);
  const [custSearch, setCustSearch] = useState('');
  const [custArea, setCustArea] = useState('');
  const [custActive, setCustActive] = useState('ALL');

  const [techSearch, setTechSearch] = useState('');
  const [techStatusFilter, setTechStatusFilter] = useState('ALL');
  const [techVerifyFilter, setTechVerifyFilter] = useState('ALL');
  const [techPage, setTechPage] = useState(1);
  const [techLimit, setTechLimit] = useState(20);

  const [masterTab, setMasterTab] = useState<'services' | 'brands' | 'types' | 'parts' | 'areas' | 'commission' | 'penalty'>('services');
  const [masterSearch, setMasterSearch] = useState('');
  const [servicesAll, setServicesAll] = useState<ServiceType[]>([]);
  const [brandsAll, setBrandsAll] = useState<AcBrand[]>([]);
  const [typesAll, setTypesAll] = useState<AcType[]>([]);
  const [areasAll, setAreasAll] = useState<ServiceArea[]>([]);
  const [partsAll, setPartsAll] = useState<SparePart[]>([]);
  const [commissionRules, setCommissionRules] = useState<CommissionRuleRow[]>([]);
  const [penaltyRules, setPenaltyRules] = useState<PenaltyRuleRow[]>([]);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [techViewMode, setTechViewMode] = useState<'table' | 'map'>('table');

  // Customer modals
  const [showCustModal, setShowCustModal] = useState(false);
  const [editCustId, setEditCustId] = useState<number | null>(null);
  const [custForm, setCustForm] = useState<{
    fullName: string;
    mobile: string;
    email: string;
    defaultAddress: string;
    serviceAreaId: string;
    isActive: boolean;
    city: string;
    pincode: string;
    latitude: number | null;
    longitude: number | null;
  }>({
    fullName: '',
    mobile: '',
    email: '',
    defaultAddress: '',
    serviceAreaId: '',
    isActive: true,
    city: '',
    pincode: '',
    latitude: null,
    longitude: null,
  });

  // Technician modals
  const [showTechModal, setShowTechModal] = useState(false);
  const [editTechId, setEditTechId] = useState<number | null>(null);
  const [techForm, setTechForm] = useState<{
    fullName: string;
    mobile: string;
    email: string;
    city: string;
    experienceYears: number;
    maxActiveJobs: number;
    currentLat: number | null;
    currentLng: number | null;
  }>({
    fullName: '',
    mobile: '',
    email: '',
    city: 'Ahmedabad',
    experienceYears: 3,
    maxActiveJobs: 3,
    currentLat: null,
    currentLng: null,
  });
  const [skillsTarget, setSkillsTarget] = useState<TechnicianItem | null>(null);
  const [skillIdsSel, setSkillIdsSel] = useState<number[]>([]);
  const [areaIdsSel, setAreaIdsSel] = useState<number[]>([]);

  // Master modals
  const [showSvcModal, setShowSvcModal] = useState(false);
  const [editSvcId, setEditSvcId] = useState<number | null>(null);
  const [svcForm, setSvcForm] = useState({ name: '', customerCharge: 1000, technicianAmount: 700, estimatedMinutes: 60, description: '', isActive: true });

  const [showBrandModal, setShowBrandModal] = useState(false);
  const [editBrandId, setEditBrandId] = useState<number | null>(null);
  const [brandForm, setBrandForm] = useState({ name: '', country: '' });

  const [showTypeModal, setShowTypeModal] = useState(false);
  const [editTypeId, setEditTypeId] = useState<number | null>(null);
  const [typeForm, setTypeForm] = useState({ name: '', description: '' });

  const [showAreaModal, setShowAreaModal] = useState(false);
  const [editAreaId, setEditAreaId] = useState<number | null>(null);
  const [areaForm, setAreaForm] = useState({ name: '', city: 'Ahmedabad', state: 'Gujarat', pincodePrefix: '' });

  const [showPartModal, setShowPartModal] = useState(false);
  const [editPartId, setEditPartId] = useState<number | null>(null);
  const [partForm, setPartForm] = useState({ name: '', sku: '', category: 'General', unitPrice: 500, stockQty: 20, unit: 'pcs' });

  const [showCommModal, setShowCommModal] = useState(false);
  const [editCommId, setEditCommId] = useState<number | null>(null);
  const [commForm, setCommForm] = useState({ name: '', scope: 'SERVICE' as 'SERVICE' | 'TECHNICIAN' | 'AREA', calcType: 'FIXED' as 'FIXED' | 'PERCENTAGE', technicianValue: 700, priority: 10 });

  const [showPenRuleModal, setShowPenRuleModal] = useState(false);
  const [editPenRuleId, setEditPenRuleId] = useState<number | null>(null);
  const [penRuleForm, setPenRuleForm] = useState({ code: '', name: '', penaltyType: 'LATE_ARRIVAL' as PenaltyRuleRow['penaltyType'], calcType: 'FIXED' as 'FIXED' | 'PERCENTAGE', amount: 150, requiresApproval: true, conditionNotes: '' });

  const notify = (text: string, type: 'ok' | 'err' = 'ok') => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3500);
  };

  const loadCustomers = async (p = custPage) => {
    const qs = new URLSearchParams({ page: String(p), limit: String(custLimit), active: custActive });
    if (custSearch.trim()) qs.set('search', custSearch.trim());
    if (custArea) qs.set('serviceAreaId', custArea);
    const res = await authFetch(`/api/customers?${qs.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setCustomers(j.customers ?? []);
      setCustTotal(j.total ?? 0);
    }
  };

  const loadMasters = async () => {
    const [s, b, t, a, p, c, pr] = await Promise.all([
      authFetch('/api/service-types').then((r) => (r.ok ? r.json() : null)),
      authFetch('/api/ac-brands').then((r) => (r.ok ? r.json() : null)),
      authFetch('/api/ac-types').then((r) => (r.ok ? r.json() : null)),
      authFetch('/api/service-areas').then((r) => (r.ok ? r.json() : null)),
      authFetch('/api/spare-parts').then((r) => (r.ok ? r.json() : null)),
      authFetch('/api/commission-rules').then((r) => (r.ok ? r.json() : null)),
      authFetch('/api/penalty-rules').then((r) => (r.ok ? r.json() : null)),
    ]);
    setServicesAll(s?.serviceTypes ?? []);
    setBrandsAll(b?.brands ?? []);
    setTypesAll(t?.acTypes ?? []);
    setAreasAll(a?.serviceAreas ?? []);
    setPartsAll(p?.spareParts ?? []);
    setCommissionRules(c?.rules ?? []);
    setPenaltyRules(pr?.rules ?? []);
  };

  useEffect(() => {
    if (view === 'customers') loadCustomers();
  }, [view, custPage, custLimit, custArea, custActive]);

  useEffect(() => {
    if (view === 'masters') loadMasters();
  }, [view]);

  const banner = notice && (
    <div className={`rounded-lg border px-4 py-2 text-xs ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
      {notice.text}
    </div>
  );

  // ==================== CUSTOMERS VIEW ====================
  if (view === 'customers') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Customer Directory</h2>
            <p className="text-xs text-slate-500">Full CRUD management for residential and commercial customers</p>
          </div>
          <button
            onClick={() => {
              setEditCustId(null);
              setCustForm({ fullName: '', mobile: '', email: '', defaultAddress: '', serviceAreaId: '', isActive: true, city: '', pincode: '', latitude: null, longitude: null });
              setShowCustModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <Plus className="h-3.5 w-3.5" /> Add Customer
          </button>
        </div>
        {banner}

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={custSearch}
              onChange={(e) => setCustSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { setCustPage(1); loadCustomers(1); } }}
              placeholder="Search name, code, mobile, or email..."
              className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <select value={custArea} onChange={(e) => { setCustArea(e.target.value); setCustPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
            <option value="">All Areas</option>
            {catalog?.serviceAreas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <select value={custActive} onChange={(e) => { setCustActive(e.target.value); setCustPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
            <option value="ALL">All Status</option>
            <option value="true">Active Only</option>
            <option value="false">Inactive Only</option>
          </select>
          <button onClick={() => { setCustPage(1); loadCustomers(1); }} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">Filter</button>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Mobile</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Area</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-navy-800">{c.customerCode}</td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-semibold text-slate-900">{c.fullName}</div>
                      <div className="text-[11px] text-slate-500 max-w-xs truncate">{c.defaultAddress || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-slate-700">{c.mobile}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{c.email || '—'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{c.serviceAreaName || '—'}</td>
                    <td className={`px-4 py-3 text-xs font-semibold ${c.isActive ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {c.isActive ? 'Active' : 'Inactive'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          onClick={() => {
                            setEditCustId(c.id);
                            setCustForm({
                              fullName: c.fullName,
                              mobile: c.mobile,
                              email: c.email || '',
                              defaultAddress: c.defaultAddress || '',
                              serviceAreaId: c.serviceAreaId ? String(c.serviceAreaId) : '',
                              isActive: c.isActive,
                              city: '',
                              pincode: '',
                              latitude: null,
                              longitude: null,
                            });
                            setShowCustModal(true);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        {c.isActive && (
                          <button
                            onClick={async () => {
                              const res = await authFetch(`/api/customers/${c.id}`, { method: 'DELETE' });
                              if (res.ok) {
                                notify('Customer deactivated.');
                                loadCustomers();
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {customers.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-500">No customers match this filter.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination page={custPage} limit={custLimit} total={custTotal} onPageChange={setCustPage} onLimitChange={(l) => { setCustLimit(l); setCustPage(1); }} label="customers" />
        </div>

        {showCustModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const payload = {
                  fullName: custForm.fullName,
                  mobile: custForm.mobile,
                  email: custForm.email,
                  defaultAddress: custForm.defaultAddress,
                  serviceAreaId: custForm.serviceAreaId ? Number(custForm.serviceAreaId) : null,
                  isActive: custForm.isActive,
                  ...(editCustId
                    ? {}
                    : {
                        city: custForm.city || undefined,
                        pincode: custForm.pincode || undefined,
                        latitude: custForm.latitude,
                        longitude: custForm.longitude,
                      }),
                };
                const res = await authFetch(editCustId ? `/api/customers/${editCustId}` : '/api/customers', {
                  method: editCustId ? 'PUT' : 'POST',
                  body: JSON.stringify(payload),
                });
                const j = await res.json().catch(() => ({}));
                if (!res.ok) {
                  notify(j.error || 'Could not save customer.', 'err');
                  return;
                }
                setShowCustModal(false);
                loadCustomers();
                notify(editCustId ? 'Customer updated.' : 'Customer created.');
              }}
              className="my-auto w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 space-y-3 shadow-xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold">{editCustId ? 'Edit Customer' : 'Add Customer'}</h3>
                <button type="button" onClick={() => setShowCustModal(false)}><X className="h-4 w-4 text-slate-400" /></button>
              </div>
              <input required placeholder="Full Name" value={custForm.fullName} onChange={(e) => setCustForm({ ...custForm, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <input required placeholder="Mobile Number" value={custForm.mobile} onChange={(e) => setCustForm({ ...custForm, mobile: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <input type="email" placeholder="Email Address" value={custForm.email} onChange={(e) => setCustForm({ ...custForm, email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <select value={custForm.serviceAreaId} onChange={(e) => setCustForm({ ...custForm, serviceAreaId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                <option value="">Select Service Area (optional)</option>
                {catalog?.serviceAreas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              <div className="text-xs">
                <label className="mb-1 block font-medium text-slate-600">Default Address (Google Autocomplete)</label>
                <GoogleAddressInput
                  compact
                  allowGps
                  allowMapPicker
                  showCoordinates
                  value={custForm.defaultAddress}
                  onChange={(val) => setCustForm({ ...custForm, defaultAddress: val })}
                  initialLat={custForm.latitude}
                  initialLng={custForm.longitude}
                  placeholder="Search street, society, landmark..."
                  onSelectAddress={(parsed) => {
                    const areas = catalog?.serviceAreas ?? [];
                    const match =
                      (parsed.pincode && areas.find((a) => a.pincodePrefix && parsed.pincode.startsWith(a.pincodePrefix))) ||
                      areas.find((a) => parsed.formattedAddress.toLowerCase().includes(a.name.toLowerCase())) ||
                      (parsed.city && areas.find((a) => a.city.toLowerCase() === parsed.city.toLowerCase()));
                    setCustForm((prev) => ({
                      ...prev,
                      defaultAddress: parsed.formattedAddress || parsed.addressLine,
                      city: parsed.city,
                      pincode: parsed.pincode,
                      latitude: parsed.lat,
                      longitude: parsed.lng,
                      serviceAreaId: match ? String(match.id) : prev.serviceAreaId,
                    }));
                  }}
                />
              </div>
              {editCustId && (
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={custForm.isActive} onChange={(e) => setCustForm({ ...custForm, isActive: e.target.checked })} />
                  Active customer account
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCustModal(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs">Cancel</button>
                <button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Save</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ==================== TECHNICIANS & FREE TECHNICIANS VIEW ====================
  if (view === 'technicians' || view === 'free-technicians') {
    const filtered = technicians.filter((t) => {
      if (view === 'free-technicians' && !t.isFree) return false;
      if (techStatusFilter !== 'ALL' && t.status !== techStatusFilter) return false;
      if (techVerifyFilter !== 'ALL' && t.verificationStatus !== techVerifyFilter) return false;
      if (techSearch.trim()) {
        const q = techSearch.toLowerCase();
        if (!t.fullName.toLowerCase().includes(q) && !t.employeeCode.toLowerCase().includes(q) && !t.mobile.includes(q)) return false;
      }
      return true;
    });
    const paged = filtered.slice((techPage - 1) * techLimit, techPage * techLimit);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              {view === 'free-technicians' ? 'Free & Available Technicians' : 'Technician Roster'}
            </h2>
            <p className="text-xs text-slate-500">
              {view === 'free-technicians'
                ? 'Verified technicians currently free and eligible for immediate dispatch'
                : 'Manage profiles, verification, skills, service areas, capacity, and availability'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTechViewMode('table')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-medium ${techViewMode === 'table' ? 'bg-navy-900 text-white' : 'text-slate-600'}`}
              >
                <List className="h-3.5 w-3.5" /> Table
              </button>
              <button
                type="button"
                onClick={() => setTechViewMode('map')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-medium ${techViewMode === 'map' ? 'bg-navy-900 text-white' : 'text-slate-600'}`}
              >
                <MapIcon className="h-3.5 w-3.5" /> Live Map
              </button>
            </div>
            {view === 'technicians' && (
              <button
                onClick={() => {
                  setEditTechId(null);
                  setTechForm({ fullName: '', mobile: '', email: '', city: 'Ahmedabad', experienceYears: 3, maxActiveJobs: 3, currentLat: null, currentLng: null });
                  setShowTechModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Technician
              </button>
            )}
          </div>
        </div>
        {banner}

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={techSearch}
              onChange={(e) => { setTechSearch(e.target.value); setTechPage(1); }}
              placeholder="Search name, code, or mobile..."
              className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          {view === 'technicians' && (
            <>
              <select value={techStatusFilter} onChange={(e) => { setTechStatusFilter(e.target.value); setTechPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
                <option value="ALL">All Availability</option>
                <option value="AVAILABLE">Available</option>
                <option value="BUSY">Busy</option>
                <option value="OFFLINE">Offline</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
              <select value={techVerifyFilter} onChange={(e) => { setTechVerifyFilter(e.target.value); setTechPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
                <option value="ALL">All Verification</option>
                <option value="APPROVED">Approved</option>
                <option value="PENDING">Pending</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </>
          )}
        </div>

        {techViewMode === 'map' && (
          <AdminServiceMapView technicians={filtered} heightClass="h-[460px]" />
        )}

        <div className={`${techViewMode === 'map' ? 'hidden' : ''} rounded-lg border border-slate-200 bg-white overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3">Technician</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Workload</th>
                  <th className="px-4 py-3 text-right">Wallet</th>
                  <th className="px-4 py-3 text-right">Cash Held</th>
                  <th className="px-4 py-3 text-right">Rating</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="text-xs font-semibold text-slate-900">{t.fullName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{t.employeeCode} · {t.mobile} · {t.city}</div>
                    </td>
                    <td className={`px-4 py-3 text-xs font-semibold ${statusTextColor(t.verificationStatus)}`}>
                      {humanStatus(t.verificationStatus)}
                    </td>
                    <td className={`px-4 py-3 text-xs font-semibold ${statusTextColor(t.status)}`}>
                      {humanStatus(t.status)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs tabular-nums text-slate-700">{t.activeJobs} / {t.maxActiveJobs}</td>
                    <td className="px-4 py-3 text-right text-xs tabular-nums font-semibold text-navy-900">{formatINR(t.walletBalance)}</td>
                    <td className="px-4 py-3 text-right text-xs tabular-nums text-amber-700">{formatINR(t.cashInHand)}</td>
                    <td className="px-4 py-3 text-right text-xs tabular-nums text-amber-600">{Number(t.avgRating).toFixed(2)} ★</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        {!t.isVerified && (
                          <button
                            onClick={async () => {
                              await authFetch(`/api/technicians/${t.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ verificationStatus: 'APPROVED' }),
                              });
                              onRefresh();
                              notify(`${t.fullName} approved.`);
                            }}
                            className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Approve
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setSkillsTarget(t);
                            setSkillIdsSel(t.skillIds ?? []);
                            setAreaIdsSel(t.areaIds ?? []);
                          }}
                          title="Assign skills & areas"
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Settings2 className="h-3 w-3" /> Skills
                        </button>
                        <button
                          onClick={() => {
                            setEditTechId(t.id);
                            setTechForm({
                              fullName: t.fullName,
                              mobile: t.mobile,
                              email: t.email || '',
                              city: t.city || 'Ahmedabad',
                              experienceYears: t.experienceYears ?? 0,
                              maxActiveJobs: t.maxActiveJobs ?? 3,
                              currentLat: t.currentLat != null ? Number(t.currentLat) : null,
                              currentLng: t.currentLng != null ? Number(t.currentLng) : null,
                            });
                            setShowTechModal(true);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          onClick={async () => {
                            const next = t.status === 'AVAILABLE' ? 'OFFLINE' : 'AVAILABLE';
                            await authFetch(`/api/technicians/${t.id}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
                            onRefresh();
                            notify(`${t.fullName} set to ${next}.`);
                          }}
                          className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          {t.status === 'AVAILABLE' ? 'Offline' : 'Online'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {paged.length === 0 && (
                  <tr><td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-500">No technicians match this view.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination page={techPage} limit={techLimit} total={filtered.length} onPageChange={setTechPage} onLimitChange={(l) => { setTechLimit(l); setTechPage(1); }} label="technicians" />
        </div>

        {showTechModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await authFetch(editTechId ? `/api/technicians/${editTechId}` : '/api/technicians', {
                  method: editTechId ? 'PATCH' : 'POST',
                  body: JSON.stringify(
                    editTechId
                      ? techForm
                      : {
                          ...techForm,
                          skillIds: catalog?.services.map((s) => s.id) ?? [],
                          areaIds: catalog?.serviceAreas.map((a) => a.id) ?? [],
                        }
                  ),
                });
                const j = await res.json().catch(() => ({}));
                if (!res.ok) {
                  notify(j.error || 'Could not save technician.', 'err');
                  return;
                }
                setShowTechModal(false);
                onRefresh();
                notify(editTechId ? 'Technician profile updated.' : 'Technician added and verified.');
              }}
              className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-3 shadow-xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold">{editTechId ? 'Edit Technician' : 'Add Technician'}</h3>
                <button type="button" onClick={() => setShowTechModal(false)}><X className="h-4 w-4 text-slate-400" /></button>
              </div>
              <input required placeholder="Full Name" value={techForm.fullName} onChange={(e) => setTechForm({ ...techForm, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <input required placeholder="Mobile Number" value={techForm.mobile} onChange={(e) => setTechForm({ ...techForm, mobile: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <input placeholder="Email" value={techForm.email} onChange={(e) => setTechForm({ ...techForm, email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <div className="text-xs">
                <label className="mb-1 block font-medium text-slate-600">Base City / Location (Google Autocomplete)</label>
                <GoogleAddressInput
                  compact
                  allowGps
                  allowMapPicker
                  showCoordinates
                  value={techForm.city}
                  onChange={(val) => setTechForm({ ...techForm, city: val })}
                  initialLat={techForm.currentLat}
                  initialLng={techForm.currentLng}
                  placeholder="Search technician base area or city..."
                  onSelectAddress={(parsed) => {
                    setTechForm((prev) => ({
                      ...prev,
                      city: parsed.city || parsed.addressLine || prev.city,
                      currentLat: parsed.lat,
                      currentLng: parsed.lng,
                    }));
                  }}
                />
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="text-[11px] text-slate-500">Experience (yrs)</label>
                  <input type="number" min={0} value={techForm.experienceYears} onChange={(e) => setTechForm({ ...techForm, experienceYears: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500">Max Active Jobs</label>
                  <input type="number" min={1} max={10} value={techForm.maxActiveJobs} onChange={(e) => setTechForm({ ...techForm, maxActiveJobs: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowTechModal(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs">Cancel</button>
                <button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Save</button>
              </div>
            </form>
          </div>
        )}

        {skillsTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold">Skills & Areas — {skillsTarget.fullName}</h3>
                <button type="button" onClick={() => setSkillsTarget(null)}><X className="h-4 w-4 text-slate-400" /></button>
              </div>
              <div className="space-y-2 text-xs">
                <div className="font-semibold text-slate-700">Service Skills</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {catalog?.services.map((s) => (
                    <label key={s.id} className="flex items-center gap-2 rounded border border-slate-200 px-2.5 py-1.5">
                      <input
                        type="checkbox"
                        checked={skillIdsSel.includes(s.id)}
                        onChange={() => setSkillIdsSel((prev) => (prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]))}
                      />
                      {s.name}
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-2 text-xs">
                <div className="font-semibold text-slate-700">Assigned Service Areas</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {catalog?.serviceAreas.map((a) => (
                    <label key={a.id} className="flex items-center gap-2 rounded border border-slate-200 px-2.5 py-1.5">
                      <input
                        type="checkbox"
                        checked={areaIdsSel.includes(a.id)}
                        onChange={() => setAreaIdsSel((prev) => (prev.includes(a.id) ? prev.filter((x) => x !== a.id) : [...prev, a.id]))}
                      />
                      {a.name}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSkillsTarget(null)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button>
                <button
                  onClick={async () => {
                    const res = await authFetch(`/api/technicians/${skillsTarget.id}/skills-areas`, {
                      method: 'PUT',
                      body: JSON.stringify({ skillIds: skillIdsSel, areaIds: areaIdsSel }),
                    });
                    if (res.ok) {
                      setSkillsTarget(null);
                      onRefresh();
                      notify('Technician skills and service areas updated.');
                    }
                  }}
                  className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Save Assignment
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== MASTERS CONSOLE (FULL CRUD ON ALL 7 TABS) ====================
  const tabs: Array<{ key: typeof masterTab; label: string }> = [
    { key: 'services', label: 'Service Types' },
    { key: 'brands', label: 'AC Brands' },
    { key: 'types', label: 'AC Types' },
    { key: 'parts', label: 'Spare Parts' },
    { key: 'areas', label: 'Service Areas' },
    { key: 'commission', label: 'Commission Rules' },
    { key: 'penalty', label: 'Penalty Rules' },
  ];

  const q = masterSearch.trim().toLowerCase();
  const refreshAllMasters = async () => {
    await loadMasters();
    onRefresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => { setMasterTab(t.key); setMasterSearch(''); }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                masterTab === t.key ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input value={masterSearch} onChange={(e) => setMasterSearch(e.target.value)} placeholder="Search master..." className="w-52 rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs" />
        </div>
      </div>
      {banner}

      {/* Service Types */}
      {masterTab === 'services' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              onClick={() => {
                setEditSvcId(null);
                setSvcForm({ name: '', customerCharge: 1000, technicianAmount: 700, estimatedMinutes: 60, description: '', isActive: true });
                setShowSvcModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add Service
            </button>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                  <th className="px-4 py-3">Service Name</th>
                  <th className="px-4 py-3 text-right">Customer Charge</th>
                  <th className="px-4 py-3 text-right">Technician Payout</th>
                  <th className="px-4 py-3 text-right">Platform Margin</th>
                  <th className="px-4 py-3 text-right">Est. Time</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {servicesAll.filter((s) => !q || s.name.toLowerCase().includes(q)).map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{s.name}</div>
                      <div className="text-[11px] text-slate-500">{s.description}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatINR(s.customerCharge)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-emerald-700">{formatINR(s.technicianAmount)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-navy-800">{formatINR(s.platformAmount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">{s.estimatedMinutes} min</td>
                    <td className={`px-4 py-3 font-semibold ${s.isActive ? 'text-emerald-700' : 'text-rose-700'}`}>{s.isActive ? 'Active' : 'Inactive'}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          onClick={() => {
                            setEditSvcId(s.id);
                            setSvcForm({
                              name: s.name,
                              customerCharge: Number(s.customerCharge),
                              technicianAmount: Number(s.technicianAmount),
                              estimatedMinutes: s.estimatedMinutes,
                              description: s.description || '',
                              isActive: s.isActive,
                            });
                            setShowSvcModal(true);
                          }}
                          className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        {s.isActive && (
                          <button
                            onClick={async () => {
                              await authFetch(`/api/service-types/${s.id}`, { method: 'DELETE' });
                              await refreshAllMasters();
                              notify('Service deactivated.');
                            }}
                            className="rounded border border-rose-200 p-1 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* AC Brands */}
      {masterTab === 'brands' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button onClick={() => { setEditBrandId(null); setBrandForm({ name: '', country: '' }); setShowBrandModal(true); }} className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Add Brand
            </button>
          </div>
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500"><th className="px-4 py-2.5">Brand Name</th><th className="px-4 py-2.5">Country</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {brandsAll.filter((b) => !q || b.name.toLowerCase().includes(q)).map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-2.5 font-medium">{b.name}</td>
                    <td className="px-4 py-2.5 text-slate-500">{b.country || '—'}</td>
                    <td className={`px-4 py-2.5 font-semibold ${b.isActive ? 'text-emerald-700' : 'text-rose-700'}`}>{b.isActive ? 'Active' : 'Inactive'}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => { setEditBrandId(b.id); setBrandForm({ name: b.name, country: b.country || '' }); setShowBrandModal(true); }} className="rounded border border-slate-200 p-1"><Pencil className="h-3 w-3" /></button>
                        <button onClick={async () => { await authFetch(`/api/ac-brands/${b.id}`, { method: 'DELETE' }); await refreshAllMasters(); notify('Brand removed/deactivated.'); }} className="rounded border border-rose-200 p-1 text-rose-600"><Trash2 className="h-3 w-3" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* AC Types */}
      {masterTab === 'types' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button onClick={() => { setEditTypeId(null); setTypeForm({ name: '', description: '' }); setShowTypeModal(true); }} className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Add AC Type
            </button>
          </div>
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500"><th className="px-4 py-2.5">AC Type</th><th className="px-4 py-2.5">Description</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {typesAll.filter((a) => !q || a.name.toLowerCase().includes(q)).map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-medium">{a.name}</td>
                    <td className="px-4 py-2.5 text-slate-500">{a.description || '—'}</td>
                    <td className={`px-4 py-2.5 font-semibold ${a.isActive ? 'text-emerald-700' : 'text-rose-700'}`}>{a.isActive ? 'Active' : 'Inactive'}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => { setEditTypeId(a.id); setTypeForm({ name: a.name, description: a.description || '' }); setShowTypeModal(true); }} className="rounded border border-slate-200 p-1"><Pencil className="h-3 w-3" /></button>
                        <button onClick={async () => { await authFetch(`/api/ac-types/${a.id}`, { method: 'DELETE' }); await refreshAllMasters(); notify('AC type removed/deactivated.'); }} className="rounded border border-rose-200 p-1 text-rose-600"><Trash2 className="h-3 w-3" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Service Areas */}
      {masterTab === 'areas' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button onClick={() => { setEditAreaId(null); setAreaForm({ name: '', city: 'Ahmedabad', state: 'Gujarat', pincodePrefix: '' }); setShowAreaModal(true); }} className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Add Service Area
            </button>
          </div>
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500"><th className="px-4 py-2.5">Area Name</th><th className="px-4 py-2.5">City / State</th><th className="px-4 py-2.5">Pincode Prefix</th><th className="px-4 py-2.5 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {areasAll.filter((a) => !q || a.name.toLowerCase().includes(q) || a.city.toLowerCase().includes(q)).map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-medium">{a.name}</td>
                    <td className="px-4 py-2.5 text-slate-500">{a.city}, {a.state}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-600">{a.pincodePrefix || '—'}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => { setEditAreaId(a.id); setAreaForm({ name: a.name, city: a.city, state: a.state, pincodePrefix: a.pincodePrefix || '' }); setShowAreaModal(true); }} className="rounded border border-slate-200 p-1"><Pencil className="h-3 w-3" /></button>
                        <button onClick={async () => { await authFetch(`/api/service-areas/${a.id}`, { method: 'DELETE' }); await refreshAllMasters(); notify('Service area removed/deactivated.'); }} className="rounded border border-rose-200 p-1 text-rose-600"><Trash2 className="h-3 w-3" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Spare Parts */}
      {masterTab === 'parts' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button onClick={() => { setEditPartId(null); setPartForm({ name: '', sku: '', category: 'General', unitPrice: 500, stockQty: 20, unit: 'pcs' }); setShowPartModal(true); }} className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Add Spare Part
            </button>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500"><th className="px-4 py-2.5">SKU</th><th className="px-4 py-2.5">Part Name</th><th className="px-4 py-2.5">Category</th><th className="px-4 py-2.5 text-right">Unit Price</th><th className="px-4 py-2.5 text-right">Stock</th><th className="px-4 py-2.5 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {partsAll.filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 font-mono text-navy-800">{p.sku}</td>
                    <td className="px-4 py-2.5 font-medium">{p.name}</td>
                    <td className="px-4 py-2.5 text-slate-500">{p.category}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium">{formatINR(p.unitPrice)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{p.stockQty} {p.unit}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => { setEditPartId(p.id); setPartForm({ name: p.name, sku: p.sku, category: p.category, unitPrice: Number(p.unitPrice), stockQty: p.stockQty, unit: p.unit }); setShowPartModal(true); }} className="rounded border border-slate-200 p-1"><Pencil className="h-3 w-3" /></button>
                        <button onClick={async () => { await authFetch(`/api/spare-parts/${p.id}`, { method: 'DELETE' }); await refreshAllMasters(); notify('Spare part removed/deactivated.'); }} className="rounded border border-rose-200 p-1 text-rose-600"><Trash2 className="h-3 w-3" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Commission Rules */}
      {masterTab === 'commission' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button onClick={() => { setEditCommId(null); setCommForm({ name: '', scope: 'SERVICE', calcType: 'FIXED', technicianValue: 700, priority: 10 }); setShowCommModal(true); }} className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Add Rule
            </button>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500"><th className="px-4 py-2.5">Rule Name</th><th className="px-4 py-2.5">Scope</th><th className="px-4 py-2.5">Type</th><th className="px-4 py-2.5 text-right">Technician Value</th><th className="px-4 py-2.5 text-right">Priority</th><th className="px-4 py-2.5 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {commissionRules.filter((r) => !q || r.name.toLowerCase().includes(q)).map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-medium">{r.name}</td>
                    <td className="px-4 py-2.5 text-slate-600">{humanStatus(r.scope)}</td>
                    <td className="px-4 py-2.5 text-slate-600">{humanStatus(r.calcType)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-emerald-700">{r.calcType === 'PERCENTAGE' ? `${r.technicianValue}%` : formatINR(r.technicianValue)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.priority}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => { setEditCommId(r.id); setCommForm({ name: r.name, scope: r.scope, calcType: r.calcType, technicianValue: Number(r.technicianValue), priority: r.priority }); setShowCommModal(true); }} className="rounded border border-slate-200 p-1"><Pencil className="h-3 w-3" /></button>
                        <button onClick={async () => { await authFetch(`/api/commission-rules/${r.id}`, { method: 'DELETE' }); await loadMasters(); notify('Commission rule deleted.'); }} className="rounded border border-rose-200 p-1 text-rose-600"><Trash2 className="h-3 w-3" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Penalty Rules */}
      {masterTab === 'penalty' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button onClick={() => { setEditPenRuleId(null); setPenRuleForm({ code: '', name: '', penaltyType: 'LATE_ARRIVAL', calcType: 'FIXED', amount: 150, requiresApproval: true, conditionNotes: '' }); setShowPenRuleModal(true); }} className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Add Penalty Rule
            </button>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500"><th className="px-4 py-2.5">Code</th><th className="px-4 py-2.5">Penalty Name</th><th className="px-4 py-2.5">Type</th><th className="px-4 py-2.5 text-right">Amount</th><th className="px-4 py-2.5">Condition</th><th className="px-4 py-2.5 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {penaltyRules.filter((r) => !q || r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q)).map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-mono text-rose-700">{r.code}</td>
                    <td className="px-4 py-2.5 font-medium">{r.name}</td>
                    <td className="px-4 py-2.5 text-slate-600">{humanStatus(r.penaltyType)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-rose-700">{r.calcType === 'PERCENTAGE' ? `${r.amount}%` : formatINR(r.amount)}</td>
                    <td className="px-4 py-2.5 text-slate-500">{r.conditionNotes}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => { setEditPenRuleId(r.id); setPenRuleForm({ code: r.code, name: r.name, penaltyType: r.penaltyType, calcType: r.calcType, amount: Number(r.amount), requiresApproval: r.requiresApproval ?? true, conditionNotes: r.conditionNotes || '' }); setShowPenRuleModal(true); }} className="rounded border border-slate-200 p-1"><Pencil className="h-3 w-3" /></button>
                        <button onClick={async () => { await authFetch(`/api/penalty-rules/${r.id}`, { method: 'DELETE' }); await loadMasters(); notify('Penalty rule deleted.'); }} className="rounded border border-rose-200 p-1 text-rose-600"><Trash2 className="h-3 w-3" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Master Modals */}
      {showSvcModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={async (e) => {
            e.preventDefault();
            const res = await authFetch(editSvcId ? `/api/service-types/${editSvcId}` : '/api/service-types', { method: editSvcId ? 'PUT' : 'POST', body: JSON.stringify(svcForm) });
            if (res.ok) { setShowSvcModal(false); await refreshAllMasters(); notify(editSvcId ? 'Service updated.' : 'Service added.'); }
            else notify('Could not save service.', 'err');
          }} className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-3 shadow-xl">
            <div className="flex justify-between"><h3 className="font-display font-bold">{editSvcId ? 'Edit Service Type' : 'Add Service Type'}</h3><button type="button" onClick={() => setShowSvcModal(false)}><X className="h-4 w-4" /></button></div>
            <input required placeholder="Service Name" value={svcForm.name} onChange={(e) => setSvcForm({ ...svcForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><label className="text-[11px] text-slate-500">Customer Charge (₹)</label><input type="number" required value={svcForm.customerCharge} onChange={(e) => setSvcForm({ ...svcForm, customerCharge: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums" /></div>
              <div><label className="text-[11px] text-slate-500">Technician Payout (₹)</label><input type="number" required value={svcForm.technicianAmount} onChange={(e) => setSvcForm({ ...svcForm, technicianAmount: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><label className="text-[11px] text-slate-500">Estimated Minutes</label><input type="number" min={15} value={svcForm.estimatedMinutes} onChange={(e) => setSvcForm({ ...svcForm, estimatedMinutes: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums" /></div>
              <div className="flex items-end pb-2 text-xs text-slate-600">Platform: <strong className="ml-1 text-navy-900 tabular-nums">{formatINR(Math.max(0, svcForm.customerCharge - svcForm.technicianAmount))}</strong></div>
            </div>
            <textarea placeholder="Description" value={svcForm.description} onChange={(e) => setSvcForm({ ...svcForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" rows={2} />
            {editSvcId && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={svcForm.isActive} onChange={(e) => setSvcForm({ ...svcForm, isActive: e.target.checked })} /> Active</label>}
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowSvcModal(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Save</button></div>
          </form>
        </div>
      )}

      {showBrandModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={async (e) => {
            e.preventDefault();
            const res = await authFetch(editBrandId ? `/api/ac-brands/${editBrandId}` : '/api/ac-brands', { method: editBrandId ? 'PUT' : 'POST', body: JSON.stringify(brandForm) });
            if (res.ok) { setShowBrandModal(false); await refreshAllMasters(); notify('Brand saved.'); }
          }} className="w-full max-w-sm rounded-xl border bg-white p-6 space-y-3 shadow-xl">
            <div className="flex justify-between"><h3 className="font-display font-bold">{editBrandId ? 'Edit Brand' : 'Add Brand'}</h3><button type="button" onClick={() => setShowBrandModal(false)}><X className="h-4 w-4" /></button></div>
            <input required placeholder="Brand Name" value={brandForm.name} onChange={(e) => setBrandForm({ ...brandForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input placeholder="Country of Origin" value={brandForm.country} onChange={(e) => setBrandForm({ ...brandForm, country: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowBrandModal(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Save</button></div>
          </form>
        </div>
      )}

      {showTypeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={async (e) => {
            e.preventDefault();
            const res = await authFetch(editTypeId ? `/api/ac-types/${editTypeId}` : '/api/ac-types', { method: editTypeId ? 'PUT' : 'POST', body: JSON.stringify(typeForm) });
            if (res.ok) { setShowTypeModal(false); await refreshAllMasters(); notify('AC type saved.'); }
          }} className="w-full max-w-sm rounded-xl border bg-white p-6 space-y-3 shadow-xl">
            <div className="flex justify-between"><h3 className="font-display font-bold">{editTypeId ? 'Edit AC Type' : 'Add AC Type'}</h3><button type="button" onClick={() => setShowTypeModal(false)}><X className="h-4 w-4" /></button></div>
            <input required placeholder="AC Type Name" value={typeForm.name} onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <textarea placeholder="Description" value={typeForm.description} onChange={(e) => setTypeForm({ ...typeForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" rows={2} />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowTypeModal(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Save</button></div>
          </form>
        </div>
      )}

      {showAreaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={async (e) => {
            e.preventDefault();
            const res = await authFetch(editAreaId ? `/api/service-areas/${editAreaId}` : '/api/service-areas', { method: editAreaId ? 'PUT' : 'POST', body: JSON.stringify(areaForm) });
            if (res.ok) { setShowAreaModal(false); await refreshAllMasters(); notify('Service area saved.'); }
          }} className="w-full max-w-sm rounded-xl border bg-white p-6 space-y-3 shadow-xl">
            <div className="flex justify-between"><h3 className="font-display font-bold">{editAreaId ? 'Edit Service Area' : 'Add Service Area'}</h3><button type="button" onClick={() => setShowAreaModal(false)}><X className="h-4 w-4" /></button></div>
            <div className="text-xs">
              <label className="mb-1 block font-medium text-slate-600">Lookup Area via Google Places</label>
              <GoogleAddressInput
                compact
                allowGps={false}
                value={areaForm.name}
                onChange={(val) => setAreaForm({ ...areaForm, name: val })}
                placeholder="Search locality or neighbourhood..."
                onSelectAddress={(parsed) => {
                  setAreaForm((prev) => ({
                    name: parsed.landmark || parsed.addressLine.split(',')[0]?.trim() || parsed.city || prev.name,
                    city: parsed.city || prev.city,
                    state: parsed.state || prev.state,
                    pincodePrefix: parsed.pincode ? parsed.pincode.slice(0, 4) : prev.pincodePrefix,
                  }));
                }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="City" value={areaForm.city} onChange={(e) => setAreaForm({ ...areaForm, city: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <input placeholder="State" value={areaForm.state} onChange={(e) => setAreaForm({ ...areaForm, state: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <input placeholder="Pincode Prefix (e.g. 3800)" value={areaForm.pincodePrefix} onChange={(e) => setAreaForm({ ...areaForm, pincodePrefix: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowAreaModal(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Save</button></div>
          </form>
        </div>
      )}

      {showPartModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={async (e) => {
            e.preventDefault();
            const res = await authFetch(editPartId ? `/api/spare-parts/${editPartId}` : '/api/spare-parts', { method: editPartId ? 'PUT' : 'POST', body: JSON.stringify(partForm) });
            if (res.ok) { setShowPartModal(false); await refreshAllMasters(); notify('Spare part saved.'); }
          }} className="w-full max-w-md rounded-xl border bg-white p-6 space-y-3 shadow-xl">
            <div className="flex justify-between"><h3 className="font-display font-bold">{editPartId ? 'Edit Spare Part' : 'Add Spare Part'}</h3><button type="button" onClick={() => setShowPartModal(false)}><X className="h-4 w-4" /></button></div>
            <input required placeholder="Part Name" value={partForm.name} onChange={(e) => setPartForm({ ...partForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="SKU" value={partForm.sku} onChange={(e) => setPartForm({ ...partForm, sku: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
              <input placeholder="Category" value={partForm.category} onChange={(e) => setPartForm({ ...partForm, category: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input type="number" min={0} placeholder="Price" value={partForm.unitPrice} onChange={(e) => setPartForm({ ...partForm, unitPrice: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs tabular-nums" />
              <input type="number" min={0} placeholder="Stock" value={partForm.stockQty} onChange={(e) => setPartForm({ ...partForm, stockQty: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs tabular-nums" />
              <input placeholder="Unit" value={partForm.unit} onChange={(e) => setPartForm({ ...partForm, unit: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowPartModal(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Save</button></div>
          </form>
        </div>
      )}

      {showCommModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={async (e) => {
            e.preventDefault();
            const res = await authFetch(editCommId ? `/api/commission-rules/${editCommId}` : '/api/commission-rules', { method: editCommId ? 'PUT' : 'POST', body: JSON.stringify(commForm) });
            if (res.ok) { setShowCommModal(false); await loadMasters(); notify('Commission rule saved.'); }
          }} className="w-full max-w-md rounded-xl border bg-white p-6 space-y-3 shadow-xl">
            <div className="flex justify-between"><h3 className="font-display font-bold">{editCommId ? 'Edit Commission Rule' : 'Add Commission Rule'}</h3><button type="button" onClick={() => setShowCommModal(false)}><X className="h-4 w-4" /></button></div>
            <input required placeholder="Rule Name" value={commForm.name} onChange={(e) => setCommForm({ ...commForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <div className="grid grid-cols-2 gap-2 text-xs">
              <select value={commForm.scope} onChange={(e) => setCommForm({ ...commForm, scope: e.target.value as 'SERVICE' | 'TECHNICIAN' | 'AREA' })} className="rounded-lg border border-slate-300 px-2.5 py-2">
                <option value="SERVICE">Service</option><option value="TECHNICIAN">Technician</option><option value="AREA">Area</option>
              </select>
              <select value={commForm.calcType} onChange={(e) => setCommForm({ ...commForm, calcType: e.target.value as 'FIXED' | 'PERCENTAGE' })} className="rounded-lg border border-slate-300 px-2.5 py-2">
                <option value="FIXED">Fixed (₹)</option><option value="PERCENTAGE">Percentage (%)</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div><label className="text-[11px] text-slate-500">Technician Value</label><input type="number" min={0} value={commForm.technicianValue} onChange={(e) => setCommForm({ ...commForm, technicianValue: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums" /></div>
              <div><label className="text-[11px] text-slate-500">Priority</label><input type="number" min={1} max={100} value={commForm.priority} onChange={(e) => setCommForm({ ...commForm, priority: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums" /></div>
            </div>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowCommModal(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Save</button></div>
          </form>
        </div>
      )}

      {showPenRuleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={async (e) => {
            e.preventDefault();
            const res = await authFetch(editPenRuleId ? `/api/penalty-rules/${editPenRuleId}` : '/api/penalty-rules', { method: editPenRuleId ? 'PUT' : 'POST', body: JSON.stringify(penRuleForm) });
            if (res.ok) { setShowPenRuleModal(false); await loadMasters(); notify('Penalty rule saved.'); }
          }} className="w-full max-w-md rounded-xl border bg-white p-6 space-y-3 shadow-xl">
            <div className="flex justify-between"><h3 className="font-display font-bold">{editPenRuleId ? 'Edit Penalty Rule' : 'Add Penalty Rule'}</h3><button type="button" onClick={() => setShowPenRuleModal(false)}><X className="h-4 w-4" /></button></div>
            {!editPenRuleId && <input required placeholder="Code (e.g. LATE_30)" value={penRuleForm.code} onChange={(e) => setPenRuleForm({ ...penRuleForm, code: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />}
            <input required placeholder="Rule Name" value={penRuleForm.name} onChange={(e) => setPenRuleForm({ ...penRuleForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <div className="grid grid-cols-2 gap-2 text-xs">
              <select value={penRuleForm.penaltyType} onChange={(e) => setPenRuleForm({ ...penRuleForm, penaltyType: e.target.value as PenaltyRuleRow['penaltyType'] })} className="rounded-lg border border-slate-300 px-2.5 py-2">
                <option value="LATE_ARRIVAL">Late Arrival</option><option value="REJECTION">Rejection</option><option value="CUSTOMER_COMPLAINT">Customer Complaint</option><option value="CANCELLATION">Cancellation</option><option value="SETTLEMENT_DELAY">Settlement Delay</option><option value="MANUAL">Manual</option>
              </select>
              <select value={penRuleForm.calcType} onChange={(e) => setPenRuleForm({ ...penRuleForm, calcType: e.target.value as 'FIXED' | 'PERCENTAGE' })} className="rounded-lg border border-slate-300 px-2.5 py-2">
                <option value="FIXED">Fixed (₹)</option><option value="PERCENTAGE">Percentage (%)</option>
              </select>
            </div>
            <input required type="number" min={0} placeholder="Amount" value={penRuleForm.amount} onChange={(e) => setPenRuleForm({ ...penRuleForm, amount: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs tabular-nums" />
            <textarea placeholder="Condition notes" value={penRuleForm.conditionNotes} onChange={(e) => setPenRuleForm({ ...penRuleForm, conditionNotes: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" rows={2} />
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={penRuleForm.requiresApproval} onChange={(e) => setPenRuleForm({ ...penRuleForm, requiresApproval: e.target.checked })} /> Requires admin approval before debit</label>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowPenRuleModal(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Save</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
