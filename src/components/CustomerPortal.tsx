import React, { useEffect, useState } from 'react';
import {
  Calendar,
  MapPin,
  Upload,
  CheckCircle2,
  Eye,
  Trash2,
  Plus,
  RefreshCw,
  Bell,
  User,
  Search,
  HelpCircle,
  Phone,
  Mail,
  X,
  AlertTriangle,
  Receipt,
  ShieldCheck,
  Navigation,
  Star,
  Clock,
  CreditCard,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatINR, formatShortDate, formatDateTime, humanStatus, statusTextColor, LIFECYCLE_STEPS } from '../lib/format.ts';
import type { CatalogData, ComplaintItem, UserProfile } from '../types/erp.ts';
import { ComplaintDetailModal } from './ComplaintDetailModal.tsx';
import { Pagination } from './Pagination.tsx';
import { GoogleAddressInput } from './GoogleAddressInput.tsx';

interface Props {
  user: UserProfile;
  catalog: CatalogData | null;
  onUserUpdated?: () => void;
}

interface AddressItem {
  id: number;
  label: string;
  addressLine: string;
  landmark: string;
  city: string;
  pincode: string;
  serviceAreaId: number | null;
  latitude?: string | null;
  longitude?: string | null;
  isDefault: boolean;
}

interface PaymentRow {
  id: number;
  paymentNumber: string;
  complaintId: number;
  complaintNumber: string;
  amount: string;
  paymentMode: string;
  transactionRef: string;
  status: string;
  createdAt: string;
}

interface NotificationRow {
  id: number;
  eventType: string;
  title: string;
  message: string;
  isRead: boolean;
  complaintId: number | null;
  createdAt: string;
}

const SERVICE_FALLBACK_IMAGES: Record<string, string> = {
  AC_SERVICE: '/src/assets/images/service_ac_cleaning_1798193093800.jpg',
  GAS_FILLING: '/src/assets/images/service_gas_filling_1798193096343.jpg',
  REPAIR: '/src/assets/images/service_ac_repair_1798193099867.jpg',
  AC_INSTALL: '/src/assets/images/ac_service_hero_1798193094837.jpg',
};

const cleanInitialMobile = (m?: string) => (!m || m === '0000000000' || m === '9999900000' ? '' : m);

export function CustomerPortal({ user, catalog, onUserUpdated }: Props) {
  const [tab, setTab] = useState<'book' | 'complaints' | 'payments' | 'profile' | 'notifications'>('book');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Complaints state (paginated + filtered)
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [cmpTotal, setCmpTotal] = useState(0);
  const [cmpPage, setCmpPage] = useState(1);
  const [cmpLimit, setCmpLimit] = useState(10);
  const [cmpStatus, setCmpStatus] = useState('ALL');
  const [cmpSearch, setCmpSearch] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);

  // Payments state (paginated + filtered)
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [payTotal, setPayTotal] = useState(0);
  const [payPage, setPayPage] = useState(1);
  const [payLimit, setPayLimit] = useState(10);
  const [payStatus, setPayStatus] = useState('ALL');
  const [paySearch, setPaySearch] = useState('');

  // Addresses & profile state
  const [addresses, setAddresses] = useState<AddressItem[]>([]);
  const [profileName, setProfileName] = useState(user.fullName || '');
  const [profileMobile, setProfileMobile] = useState(cleanInitialMobile(user.mobile));
  const [profileDefaultAddr, setProfileDefaultAddr] = useState('');
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrLine, setAddrLine] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');
  const [addrCity, setAddrCity] = useState('Ahmedabad');
  const [addrPincode, setAddrPincode] = useState('');
  const [addrAreaId, setAddrAreaId] = useState('');
  const [addrNewCoords, setAddrNewCoords] = useState<{ lat: number | null; lng: number | null }>({ lat: null, lng: null });

  // Notifications & preferences state
  const [notifs, setNotifs] = useState<NotificationRow[]>([]);
  const [notifTotal, setNotifTotal] = useState(0);
  const [notifPage, setNotifPage] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState({ pushEnabled: true, emailEnabled: true, smsEnabled: false, whatsappEnabled: false });

  // Booking form
  const [serviceTypeId, setServiceTypeId] = useState('');
  const [acTypeId, setAcTypeId] = useState('');
  const [acBrandId, setAcBrandId] = useState('');
  const [serviceAreaId, setServiceAreaId] = useState('');
  const [mobile, setMobile] = useState(cleanInitialMobile(user.mobile));
  const [address, setAddress] = useState('');
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);
  const [bookingCoords, setBookingCoords] = useState<{ lat: number | null; lng: number | null; city: string; pincode: string }>({
    lat: null,
    lng: null,
    city: '',
    pincode: '',
  });
  const [description, setDescription] = useState('');
  const [preferredDate, setPreferredDate] = useState(new Date().toISOString().slice(0, 10));
  const [preferredTime, setPreferredTime] = useState('11:00 AM - 01:00 PM');
  const [attachments, setAttachments] = useState<Array<{ fileName: string; mimeType: string; dataUrl: string }>>([]);

  useEffect(() => {
    if (catalog) {
      if (!serviceTypeId && catalog.services[0]) setServiceTypeId(String(catalog.services[0].id));
      if (!acTypeId && catalog.acTypes[0]) setAcTypeId(String(catalog.acTypes[0].id));
      if (!acBrandId && catalog.brands[0]) setAcBrandId(String(catalog.brands[0].id));
      if (!serviceAreaId && catalog.serviceAreas[0]) setServiceAreaId(String(catalog.serviceAreas[0].id));
      if (!addrAreaId && catalog.serviceAreas[0]) setAddrAreaId(String(catalog.serviceAreas[0].id));
    }
  }, [catalog]);

  const loadComplaints = async () => {
    const params = new URLSearchParams({
      scope: 'customer',
      page: String(cmpPage),
      limit: String(cmpLimit),
    });
    if (cmpStatus !== 'ALL') params.set('status', cmpStatus);
    if (cmpSearch.trim()) params.set('search', cmpSearch.trim());
    const res = await authFetch(`/api/complaints?${params.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setComplaints(j.complaints ?? []);
      setCmpTotal(j.total ?? 0);
    }
  };

  const loadPayments = async () => {
    const params = new URLSearchParams({
      page: String(payPage),
      limit: String(payLimit),
    });
    if (payStatus !== 'ALL') params.set('status', payStatus);
    if (paySearch.trim()) params.set('search', paySearch.trim());
    const res = await authFetch(`/api/payments?${params.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setPayments(j.payments ?? []);
      setPayTotal(j.total ?? 0);
    }
  };

  const loadAddresses = async () => {
    const res = await authFetch('/api/my-addresses');
    if (res.ok) {
      const j = await res.json();
      const list: AddressItem[] = j.addresses ?? [];
      setAddresses(list);
      if (!address && list[0]) {
        const def = list.find((a) => a.isDefault) || list[0];
        setAddress(`${def.addressLine}${def.landmark ? `, ${def.landmark}` : ''}, ${def.city} - ${def.pincode}`);
        setSelectedAddressId(def.id);
        setBookingCoords({
          lat: def.latitude != null ? Number(def.latitude) : null,
          lng: def.longitude != null ? Number(def.longitude) : null,
          city: def.city || '',
          pincode: def.pincode || '',
        });
        if (def.serviceAreaId) setServiceAreaId(String(def.serviceAreaId));
      }
    }
  };

  const loadNotifications = async () => {
    const [nRes, uRes, pRes] = await Promise.all([
      authFetch(`/api/notifications?role=CUSTOMER&page=${notifPage}&limit=10`),
      authFetch('/api/notifications?role=CUSTOMER&isRead=false&limit=1'),
      authFetch('/api/notifications/preferences'),
    ]);
    if (nRes.ok) {
      const j = await nRes.json();
      setNotifs(j.notifications ?? []);
      setNotifTotal(j.total ?? 0);
    }
    if (uRes.ok) {
      const j = await uRes.json();
      setUnreadCount(j.total ?? 0);
    }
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

  const loadAll = () => {
    loadComplaints();
    loadPayments();
    loadAddresses();
    loadNotifications();
  };

  useEffect(() => {
    loadAddresses();
    loadNotifications();
  }, []);

  useEffect(() => {
    loadComplaints();
  }, [cmpPage, cmpLimit, cmpStatus]);

  useEffect(() => {
    loadPayments();
  }, [payPage, payLimit, payStatus]);

  useEffect(() => {
    loadNotifications();
  }, [notifPage]);

  useEffect(() => {
    if (!autoRefresh || tab !== 'complaints') return;
    const id = window.setInterval(loadComplaints, 30_000);
    return () => window.clearInterval(id);
  }, [autoRefresh, tab, cmpPage, cmpLimit, cmpStatus, cmpSearch]);

  const selectedService = catalog?.services.find((s) => String(s.id) === serviceTypeId);
  const freeCancelHours = catalog?.settings.FREE_CANCELLATION_HOURS || '2';
  const cancelFeePct = catalog?.settings.CANCELLATION_FEE_PERCENT || '15';
  const supportPhone = catalog?.settings.COMPANY_PHONE || '+91-79-4000-2200';
  const supportEmail = catalog?.settings.COMPANY_EMAIL || 'support@aerocool.in';

  const handlePhotoSelect = (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setBanner({ type: 'err', text: 'Please upload JPEG, PNG, or WebP images only.' });
      return;
    }
    if (file.size > 1_800_000) {
      setBanner({ type: 'err', text: 'Each image must be smaller than 1.8 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachments((prev) => [
        ...prev.slice(0, 2),
        { fileName: file.name, mimeType: file.type, dataUrl: String(reader.result || '') },
      ]);
    };
    reader.readAsDataURL(file);
  };

  const applySavedAddress = (a: AddressItem) => {
    setAddress(`${a.addressLine}${a.landmark ? `, ${a.landmark}` : ''}, ${a.city} - ${a.pincode}`);
    setSelectedAddressId(a.id);
    setBookingCoords({
      lat: a.latitude != null ? Number(a.latitude) : null,
      lng: a.longitude != null ? Number(a.longitude) : null,
      city: a.city || '',
      pincode: a.pincode || '',
    });
    if (a.serviceAreaId) setServiceAreaId(String(a.serviceAreaId));
  };

  const matchServiceArea = (city: string, pincode: string, fullText: string) => {
    const areas = catalog?.serviceAreas ?? [];
    const hit =
      (pincode && areas.find((a) => a.pincodePrefix && pincode.startsWith(a.pincodePrefix))) ||
      areas.find((a) => fullText.toLowerCase().includes(a.name.toLowerCase())) ||
      (city && areas.find((a) => a.city.toLowerCase() === city.toLowerCase()));
    return hit ? String(hit.id) : null;
  };

  const submitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await authFetch('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({
          serviceTypeId: Number(serviceTypeId),
          acTypeId: Number(acTypeId),
          acBrandId: Number(acBrandId),
          serviceAreaId: serviceAreaId ? Number(serviceAreaId) : null,
          addressId: selectedAddressId,
          latitude: bookingCoords.lat,
          longitude: bookingCoords.lng,
          city: bookingCoords.city || undefined,
          pincode: bookingCoords.pincode || undefined,
          mobileSnapshot: mobile,
          addressSnapshot: address,
          description,
          preferredDate,
          preferredTime,
          autoAssign: true,
          attachments,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Booking failed.');
      setBanner({
        type: 'ok',
        text: `Complaint ${j.complaint?.complaintNumber} created! ${
          j.assignment?.assigned ? `Assigned to ${j.assignment.technician?.fullName}.` : 'Queued for automatic dispatch.'
        }`,
      });
      setDescription('');
      setAttachments([]);
      setCmpPage(1);
      await loadComplaints();
      loadNotifications();
      setTab('complaints');
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Unable to book service.' });
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await authFetch('/api/me/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: profileName.trim(),
          mobile: profileMobile.trim(),
          defaultAddress: profileDefaultAddr.trim(),
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Failed to save profile.');
      setMobile(profileMobile.trim());
      setBanner({ type: 'ok', text: 'Profile updated successfully.' });
      onUserUpdated?.();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Unable to update profile.' });
    } finally {
      setBusy(false);
    }
  };

  const addAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await authFetch('/api/my-addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: addrLabel.trim() || 'Home',
          addressLine: addrLine.trim(),
          landmark: addrLandmark.trim(),
          city: addrCity.trim(),
          pincode: addrPincode.trim(),
          serviceAreaId: addrAreaId ? Number(addrAreaId) : null,
          latitude: addrNewCoords.lat,
          longitude: addrNewCoords.lng,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Failed to save address.');
      setAddrLine('');
      setAddrLandmark('');
      setAddrPincode('');
      setAddrNewCoords({ lat: null, lng: null });
      setBanner({ type: 'ok', text: 'Address added to your address book.' });
      await loadAddresses();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save address.' });
    } finally {
      setBusy(false);
    }
  };

  const deleteAddress = async (id: number) => {
    const res = await authFetch(`/api/my-addresses/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setBanner({ type: 'ok', text: 'Address removed.' });
      loadAddresses();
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

  const activeComplaint = complaints.find((c) => !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(c.status));
  const activeStepIdx = activeComplaint
    ? Math.max(0, LIFECYCLE_STEPS.findIndex((s) => s.key === activeComplaint.status || (activeComplaint.status === 'PAYMENT_PENDING' && s.key === 'WORK_COMPLETED')))
    : 0;
  const TIME_SLOTS = [
    '09:00 AM - 11:00 AM',
    '11:00 AM - 01:00 PM',
    '02:00 PM - 04:00 PM',
    '04:00 PM - 06:00 PM',
    '06:00 PM - 08:00 PM',
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-20 lg:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Customer Service Portal</h1>
          <p className="text-xs text-slate-500">Book AC service, pin exact doorstep locations, track technicians live, and download receipts.</p>
        </div>
        <div className="hidden flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 lg:flex">
          {[
            { key: 'book', label: 'Book Service' },
            { key: 'complaints', label: `My Complaints (${cmpTotal})` },
            { key: 'payments', label: 'Payments & Receipts' },
            { key: 'profile', label: 'Profile & Addresses' },
            { key: 'notifications', label: unreadCount > 0 ? `Alerts (${unreadCount})` : 'Alerts' },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key as typeof tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                tab === t.key ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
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
          <button onClick={() => setBanner(null)} aria-label="Dismiss message">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* BOOK SERVICE */}
      {tab === 'book' && (
        <div className="space-y-8">
          {/* Active Service Live Tracker Card */}
          {activeComplaint && (
            <div className="rounded-xl border border-navy-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-navy-700">Active Booking · {activeComplaint.complaintNumber}</div>
                  <div className="font-display text-base font-bold text-slate-900">
                    {activeComplaint.serviceTypeName} — <span className={statusTextColor(activeComplaint.status)}>{humanStatus(activeComplaint.status)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="h-3.5 w-3.5" /> {activeComplaint.preferredDate} · {activeComplaint.preferredTime}
                    </span>
                    {activeComplaint.technicianName && (
                      <span className="inline-flex items-center gap-1">
                        Pro: <strong className="text-slate-900">{activeComplaint.technicianName}</strong>
                        {activeComplaint.technicianRating && (
                          <span className="inline-flex items-center gap-0.5 text-amber-700 tabular-nums">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                            {Number(activeComplaint.technicianRating).toFixed(1)}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeComplaint.technicianMobile && (
                    <a
                      href={`tel:${activeComplaint.technicianMobile}`}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Phone className="h-3.5 w-3.5" /> Call Pro
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedId(activeComplaint.id)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                  >
                    <Navigation className="h-3.5 w-3.5" /> Track Live Map
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-8 gap-1">
                {LIFECYCLE_STEPS.map((s, idx) => (
                  <div key={s.key} className={`h-1.5 rounded-full ${idx <= activeStepIdx ? 'bg-navy-800' : 'bg-slate-200'}`} />
                ))}
              </div>
            </div>
          )}
          <div>
            <h2 className="mb-3 font-display text-sm font-bold text-slate-900">1. Choose AC Service</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {(catalog?.services ?? []).map((svc) => {
                const active = String(svc.id) === serviceTypeId;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => setServiceTypeId(String(svc.id))}
                    className={`flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                      active ? 'border-navy-800 ring-2 ring-navy-100 bg-white' : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="aspect-[4/3] w-full bg-slate-100">
                      <img
                        src={svc.imageUrl || SERVICE_FALLBACK_IMAGES[svc.code] || '/src/assets/images/ac_service_hero_1798193094837.jpg'}
                        alt={svc.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="p-4 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-sm font-bold text-slate-900">{svc.name}</span>
                        <span className="font-display text-sm font-bold text-navy-900 tabular-nums">{formatINR(svc.customerCharge)}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-2">{svc.description}</p>
                      <div className="pt-1 text-[11px] text-slate-400 tabular-nums">Est. ~{svc.estimatedMinutes} mins</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={submitBooking} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 className="font-display text-sm font-bold text-slate-900">2. Unit Details & Appointment Slot</h2>
              {selectedService && (
                <div className="text-xs text-slate-600">
                  Base Service Charge:{' '}
                  <span className="font-display text-base font-bold text-navy-900 tabular-nums">{formatINR(selectedService.customerCharge)}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-600">AC Type</label>
                <select value={acTypeId} onChange={(e) => setAcTypeId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  {catalog?.acTypes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">AC Brand</label>
                <select value={acBrandId} onChange={(e) => setAcBrandId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  {catalog?.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Service Area</label>
                <select value={serviceAreaId} onChange={(e) => setServiceAreaId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  {catalog?.serviceAreas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Mobile Number</label>
                <input required value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="10-digit mobile number" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1 font-medium text-slate-600">
                  <Calendar className="h-3.5 w-3.5" /> Preferred Date
                </label>
                <input required type="date" value={preferredDate} onChange={(e) => setPreferredDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1.5 block font-medium text-slate-600">Select Preferred Time Slot</label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {TIME_SLOTS.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setPreferredTime(slot)}
                      className={`min-h-[42px] rounded-lg border px-2.5 py-2 text-xs font-medium tabular-nums transition-colors ${
                        preferredTime === slot
                          ? 'border-navy-900 bg-navy-900 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-navy-400'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {addresses.length > 0 && (
              <div className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-500">Quick-select saved address:</span>
                <div className="flex flex-wrap gap-2">
                  {addresses.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => applySavedAddress(a)}
                      className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        selectedAddressId === a.id
                          ? 'border-navy-800 bg-navy-50 text-navy-900'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-navy-300'
                      }`}
                    >
                      <MapPin className="h-3 w-3 text-navy-700" />
                      {a.label}: {a.addressLine.slice(0, 28)}...
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
              <div>
                <label className="mb-1 flex items-center gap-1 font-medium text-slate-600">
                  <MapPin className="h-3.5 w-3.5" /> Service Address (Google Search & Map Pin)
                </label>
                <GoogleAddressInput
                  required
                  multiline
                  rows={2}
                  allowGps
                  allowMapPicker
                  showCoordinates
                  value={address}
                  initialLat={bookingCoords.lat}
                  initialLng={bookingCoords.lng}
                  onChange={(val) => {
                    setAddress(val);
                    setSelectedAddressId(null);
                  }}
                  placeholder="Search house/flat, society, landmark, or click GPS..."
                  onSelectAddress={(parsed) => {
                    setSelectedAddressId(null);
                    setBookingCoords({
                      lat: parsed.lat,
                      lng: parsed.lng,
                      city: parsed.city,
                      pincode: parsed.pincode,
                    });
                    const matched = matchServiceArea(parsed.city, parsed.pincode, parsed.formattedAddress);
                    if (matched) setServiceAreaId(matched);
                  }}
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Problem Description</label>
                <textarea required rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g., Split AC not cooling properly, water dripping from indoor unit" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm" />
              </div>
            </div>

            {/* Transparent Price Breakdown */}
            {selectedService && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs space-y-1.5">
                <div className="flex justify-between text-slate-700">
                  <span>{selectedService.name} (Standard Fixed Visit)</span>
                  <span className="font-semibold tabular-nums">{formatINR(selectedService.customerCharge)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-emerald-700" /> 30-Day Service Warranty</span>
                  <span className="text-emerald-700 font-medium">Included</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                  <span>Estimated Total</span>
                  <span className="tabular-nums">{formatINR(selectedService.customerCharge)}</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Spare parts & extra piping (if needed) are quoted transparently before work starts.
                </p>
              </div>
            )}

            {/* Photo preview strip */}
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-3">
                {attachments.map((att, idx) => (
                  <div key={`${att.fileName}-${idx}`} className="relative h-20 w-24 overflow-hidden rounded-lg border border-slate-200">
                    <img src={att.dataUrl} alt={att.fileName} className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute right-1 top-1 rounded bg-slate-900/70 p-0.5 text-white hover:bg-rose-700"
                      aria-label="Remove photo"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
              <div className="space-y-1">
                <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" /> Upload Issue Photo (up to 3)
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && handlePhotoSelect(e.target.files[0])} />
                </label>
                <p className="text-[11px] text-slate-500">
                  Free cancellation up to {freeCancelHours}h before appointment ({cancelFeePct}% fee after).
                </p>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] rounded-lg bg-navy-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
              >
                {busy ? 'Creating Booking...' : 'Confirm Service Booking'}
              </button>
            </div>
          </form>

          {/* Help & Support Strip */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 text-xs">
            <div className="flex items-center gap-3">
              <HelpCircle className="h-5 w-5 text-navy-700 shrink-0" />
              <div>
                <div className="font-semibold text-slate-900">Need help choosing a service or support on an existing complaint?</div>
                <div className="text-slate-500">Reach AeroCool Customer Desk or raise a new complaint directly from this portal.</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-slate-700">
              <a href={`tel:${supportPhone}`} className="inline-flex items-center gap-1 font-medium text-navy-800 hover:underline tabular-nums">
                <Phone className="h-3.5 w-3.5" /> {supportPhone}
              </a>
              <a href={`mailto:${supportEmail}`} className="inline-flex items-center gap-1 font-medium text-navy-800 hover:underline">
                <Mail className="h-3.5 w-3.5" /> {supportEmail}
              </a>
            </div>
          </div>
        </div>
      )}

      {/* MY COMPLAINTS */}
      {tab === 'complaints' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'ALL', label: 'All' },
                { key: 'ACTIVE', label: 'Active' },
                { key: 'WORK_COMPLETED', label: 'Awaiting Confirmation' },
                { key: 'COMPLETED', label: 'Completed' },
                { key: 'CANCELLED', label: 'Cancelled' },
              ].map((s) => (
                <button
                  key={s.key}
                  onClick={() => {
                    setCmpStatus(s.key);
                    setCmpPage(1);
                  }}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    cmpStatus === s.key ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={cmpSearch}
                  onChange={(e) => setCmpSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setCmpPage(1);
                      loadComplaints();
                    }
                  }}
                  placeholder="Search complaint no..."
                  className="w-48 rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={autoRefresh}
                  onChange={(e) => setAutoRefresh(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Auto-refresh
              </label>
              <button
                onClick={loadComplaints}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                    <th className="px-4 py-3">Complaint No.</th>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">Technician</th>
                    <th className="px-4 py-3">Slot</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {complaints.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                        No complaints match your current filter.
                      </td>
                    </tr>
                  ) : (
                    complaints.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-navy-800">{c.complaintNumber}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{c.serviceTypeName}</div>
                          <div className="text-[11px] text-slate-500">{c.acBrandName} · {c.acTypeName}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-slate-900">{c.technicianName || 'Assigning soon'}</div>
                          {c.technicianMobile && <div className="text-[11px] text-slate-500 tabular-nums">{c.technicianMobile}</div>}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-slate-600">
                          <div>{formatShortDate(c.preferredDate)}</div>
                          <div className="text-[11px] text-slate-400">{c.preferredTime}</div>
                        </td>
                        <td className={`px-4 py-3 font-semibold ${statusTextColor(c.status)}`}>{humanStatus(c.status)}</td>
                        <td className={`px-4 py-3 font-medium ${statusTextColor(c.paymentStatus)}`}>{humanStatus(c.paymentStatus)}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold">{formatINR(c.totalAmount)}</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => setSelectedId(c.id)}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Eye className="h-3 w-3" /> Track
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={cmpPage}
              limit={cmpLimit}
              total={cmpTotal}
              label="complaints"
              onPageChange={setCmpPage}
              onLimitChange={(l) => {
                setCmpLimit(l);
                setCmpPage(1);
              }}
            />
          </div>
        </div>
      )}

      {/* PAYMENTS & RECEIPTS */}
      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={payStatus}
                onChange={(e) => {
                  setPayStatus(e.target.value);
                  setPayPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="SUCCESS">Success</option>
                <option value="VERIFIED">Verified</option>
                <option value="PENDING">Pending Verification</option>
                <option value="REFUNDED">Refunded</option>
              </select>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={paySearch}
                  onChange={(e) => setPaySearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setPayPage(1);
                      loadPayments();
                    }
                  }}
                  placeholder="Payment / complaint / ref..."
                  className="w-56 rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
            </div>
            <button
              onClick={loadPayments}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                    <th className="px-4 py-3">Payment No.</th>
                    <th className="px-4 py-3">Complaint</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-500">No payments recorded yet.</td>
                    </tr>
                  ) : (
                    payments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-navy-800">{p.paymentNumber}</td>
                        <td className="px-4 py-3 font-mono">{p.complaintNumber}</td>
                        <td className="px-4 py-3">{humanStatus(p.paymentMode)}</td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500">{p.transactionRef || '—'}</td>
                        <td className="px-4 py-3 tabular-nums text-slate-500">{formatDateTime(p.createdAt)}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold">{formatINR(p.amount)}</td>
                        <td className={`px-4 py-3 font-semibold ${statusTextColor(p.status)}`}>{humanStatus(p.status)}</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => setSelectedId(p.complaintId)}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Receipt className="h-3 w-3" /> View
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={payPage}
              limit={payLimit}
              total={payTotal}
              label="payments"
              onPageChange={setPayPage}
              onLimitChange={(l) => {
                setPayLimit(l);
                setPayPage(1);
              }}
            />
          </div>
        </div>
      )}

      {/* PROFILE & ADDRESS BOOK */}
      {tab === 'profile' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form onSubmit={saveProfile} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <User className="h-4 w-4 text-navy-700" />
              <h3 className="font-display text-sm font-bold text-slate-900">Customer Profile</h3>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-600">Email (Account ID)</label>
                <input disabled value={user.email} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-500" />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Full Name</label>
                <input required value={profileName} onChange={(e) => setProfileName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Mobile Number</label>
                <input required value={profileMobile} onChange={(e) => setProfileMobile(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Default Service Address (Google Search)</label>
                <GoogleAddressInput
                  compact
                  multiline
                  rows={2}
                  allowGps
                  value={profileDefaultAddr}
                  onChange={setProfileDefaultAddr}
                  placeholder="Primary address for quick booking"
                />
              </div>
            </div>
            <button disabled={busy} type="submit" className="rounded-lg bg-navy-900 px-5 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
              Save Profile
            </button>
          </form>

          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <MapPin className="h-4 w-4 text-navy-700" />
                <h3 className="font-display text-sm font-bold text-slate-900">Saved Addresses ({addresses.length})</h3>
              </div>
              {addresses.length === 0 ? (
                <p className="text-xs text-slate-500">No saved addresses yet. Add one below for faster bookings.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {addresses.map((a) => (
                    <div key={a.id} className="flex items-start justify-between gap-3 py-2.5">
                      <div>
                        <div className="font-semibold text-slate-900">
                          {a.label} {a.isDefault && <span className="ml-1 text-[10px] font-medium text-emerald-700">(Default)</span>}
                        </div>
                        <div className="text-slate-600">
                          {a.addressLine}{a.landmark ? `, ${a.landmark}` : ''}, {a.city} - {a.pincode}
                        </div>
                        {a.latitude != null && a.longitude != null && (
                          <div className="mt-0.5 font-mono text-[10px] text-emerald-700 tabular-nums">
                            Pinned: {Number(a.latitude).toFixed(4)}, {Number(a.longitude).toFixed(4)}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteAddress(a.id)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        aria-label="Delete address"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={addAddress} className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 text-xs">
              <div className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
                <Plus className="h-4 w-4 text-navy-700" /> Add New Address
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-600">Label</label>
                  <select value={addrLabel} onChange={(e) => setAddrLabel(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                    <option>Home</option>
                    <option>Office</option>
                    <option>Shop</option>
                    <option>Other</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-600">Service Area</label>
                  <select value={addrAreaId} onChange={(e) => setAddrAreaId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                    {catalog?.serviceAreas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-medium text-slate-600">Street Address (Google Autocomplete & Map Pin)</label>
                  <GoogleAddressInput
                    required
                    compact
                    allowGps
                    allowMapPicker
                    showCoordinates
                    value={addrLine}
                    initialLat={addrNewCoords.lat}
                    initialLng={addrNewCoords.lng}
                    onChange={setAddrLine}
                    placeholder="Search apartment, flat, street, or use GPS..."
                    onSelectAddress={(parsed) => {
                      setAddrLine(parsed.addressLine || parsed.formattedAddress);
                      if (parsed.landmark) setAddrLandmark(parsed.landmark);
                      if (parsed.city) setAddrCity(parsed.city);
                      if (parsed.pincode) setAddrPincode(parsed.pincode);
                      setAddrNewCoords({ lat: parsed.lat, lng: parsed.lng });
                      const matched = matchServiceArea(parsed.city, parsed.pincode, parsed.formattedAddress);
                      if (matched) setAddrAreaId(matched);
                    }}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-600">Landmark (optional)</label>
                  <input value={addrLandmark} onChange={(e) => setAddrLandmark(e.target.value)} placeholder="Near metro / temple" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-medium text-slate-600">City</label>
                    <input required value={addrCity} onChange={(e) => setAddrCity(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-slate-600">Pincode</label>
                    <input required value={addrPincode} onChange={(e) => setAddrPincode(e.target.value)} placeholder="380054" className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums" />
                  </div>
                </div>
              </div>
              <button disabled={busy} type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
                Save Address
              </button>
            </form>
          </div>
        </div>
      )}

      {/* NOTIFICATIONS & PREFERENCES */}
      {tab === 'notifications' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                <Bell className="h-4 w-4 text-navy-700" />
                Alerts & Service Updates
              </div>
              {unreadCount > 0 && (
                <button
                  onClick={async () => {
                    await authFetch('/api/notifications/mark-all-read', { method: 'POST', body: JSON.stringify({ role: 'CUSTOMER' }) });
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
                          View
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
                { key: 'pushEnabled', label: 'Push Notifications', desc: 'Technician arrival & status updates' },
                { key: 'emailEnabled', label: 'Email Alerts', desc: 'Invoices, receipts & booking summaries' },
                { key: 'smsEnabled', label: 'SMS Updates', desc: 'Appointment reminders via text' },
                { key: 'whatsappEnabled', label: 'WhatsApp Alerts', desc: 'Direct technician dispatch notices' },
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

      {selectedId && (
        <ComplaintDetailModal
          complaintId={selectedId}
          mode="customer"
          catalog={catalog}
          onClose={() => setSelectedId(null)}
          onUpdated={loadAll}
        />
      )}
      {/* Compact Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Customer mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white lg:hidden"
      >
        {[
          { key: 'book', label: 'Book', icon: Plus },
          { key: 'complaints', label: 'Orders', icon: Calendar },
          { key: 'payments', label: 'Pay', icon: CreditCard },
          { key: 'profile', label: 'Address', icon: MapPin },
          { key: 'notifications', label: unreadCount > 0 ? `Alerts(${unreadCount})` : 'Alerts', icon: Bell },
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
