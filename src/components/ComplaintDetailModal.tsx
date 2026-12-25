import React, { useEffect, useState } from 'react';
import {
  X,
  CheckCircle2,
  Star,
  Printer,
  Upload,
  Wrench,
  CreditCard,
  UserCheck,
  AlertTriangle,
  RefreshCw,
  Phone,
  Navigation,
  Ban,
  Clock,
  Receipt,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatINR, formatDateTime, humanStatus, statusTextColor, LIFECYCLE_STEPS } from '../lib/format.ts';
import { launchRazorpayCheckout } from '../lib/razorpay.ts';
import type { ComplaintItem, CatalogData, TechnicianItem } from '../types/erp.ts';
import { ServiceMapPanel } from './ServiceMapPanel.tsx';

interface Props {
  complaintId: number;
  mode: 'admin' | 'customer' | 'technician';
  catalog: CatalogData | null;
  technicians?: TechnicianItem[];
  onClose: () => void;
  onUpdated: () => void;
}

interface DetailResponse {
  complaint: ComplaintItem;
  timeline: Array<{ id: number; fromStatus: string; toStatus: string; changedByName: string; notes: string; createdAt: string }>;
  assignments: Array<{ id: number; technicianName: string; assignmentType: string; score: string; status: string; attemptNumber: number; rejectionReason: string; createdAt: string }>;
  workDetails: { diagnosis: string; workPerformed: string; serviceRemarks: string; additionalCharges: string; additionalChargeReason: string } | null;
  partsUsed: Array<{ id: number; partName: string; quantity: number; unitPrice: string; totalPrice: string }>;
  attachments: Array<{ id: number; attachmentType: string; fileName: string; dataUrl: string; uploadedByName: string; createdAt: string }>;
  payments: Array<{ id: number; paymentNumber: string; amount: string; paymentMode: string; transactionRef: string; status: string; paidAt?: string | null; createdAt: string }>;
  feedback: { rating: number; technicianRating: number; comments: string; createdAt: string } | null;
}

export function ComplaintDetailModal({ complaintId, mode, catalog, technicians = [], onClose, onUpdated }: Props) {
  const [data, setData] = useState<DetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  // Assign state
  const [selectedTechId, setSelectedTechId] = useState<string>('');
  // Reject state
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('Schedule conflict / unavailable at slot');
  // Cancel state
  const [showCancelBox, setShowCancelBox] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  // Work details state
  const [diagnosis, setDiagnosis] = useState('');
  const [workPerformed, setWorkPerformed] = useState('');
  const [serviceRemarks, setServiceRemarks] = useState('');
  const [additionalCharges, setAdditionalCharges] = useState('0');
  const [additionalChargeReason, setAdditionalChargeReason] = useState('');
  const [selectedPartId, setSelectedPartId] = useState('');
  const [partQty, setPartQty] = useState('1');
  const [partsDraft, setPartsDraft] = useState<Array<{ sparePartId: number; name: string; quantity: number; unitPrice: number }>>([]);
  // Payment state
  const [payMode, setPayMode] = useState<'ONLINE' | 'CASH' | 'UPI'>(mode === 'technician' ? 'CASH' : 'ONLINE');
  const [payRef, setPayRef] = useState('');
  // Feedback state
  const [rating, setRating] = useState(5);
  const [techRating, setTechRating] = useState(5);
  const [feedbackComments, setFeedbackComments] = useState('');
  // Invoice print view
  const [showInvoice, setShowInvoice] = useState(false);

  const loadDetail = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch(`/api/complaints/${complaintId}`);
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Failed to load complaint details.');
      }
      const json: DetailResponse = await res.json();
      setData(json);
      if (json.workDetails) {
        setDiagnosis(json.workDetails.diagnosis || '');
        setWorkPerformed(json.workDetails.workPerformed || '');
        setServiceRemarks(json.workDetails.serviceRemarks || '');
        setAdditionalCharges(String(Number(json.workDetails.additionalCharges || 0)));
        setAdditionalChargeReason(json.workDetails.additionalChargeReason || '');
      }
      setPartsDraft(
        json.partsUsed
          .map((p) => ({
            sparePartId: catalog?.spareParts.find((sp) => sp.name === p.partName)?.id ?? 0,
            name: p.partName,
            quantity: p.quantity,
            unitPrice: Number(p.unitPrice),
          }))
          .filter((p) => p.sparePartId > 0)
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load complaint.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [complaintId]);

  const act = async (fn: () => Promise<Response>, successMsg: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fn();
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Action failed.');
      setNotice(successMsg);
      setShowRejectBox(false);
      setShowCancelBox(false);
      await loadDetail();
      onUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoUpload = async (attachmentType: 'BEFORE' | 'AFTER' | 'COMPLAINT', file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please upload a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 1_800_000) {
      setError('Image must be smaller than 1.8 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      await act(
        () =>
          authFetch(`/api/complaints/${complaintId}/attachments`, {
            method: 'POST',
            body: JSON.stringify({ attachmentType, fileName: file.name, mimeType: file.type, dataUrl }),
          }),
        `${humanStatus(attachmentType)} photo uploaded.`
      );
    };
    reader.readAsDataURL(file);
  };

  const c = data?.complaint;
  const activeStepIdx = c
    ? Math.max(
        0,
        LIFECYCLE_STEPS.findIndex((s) => s.key === c.status || (c.status === 'PAYMENT_PENDING' && s.key === 'WORK_COMPLETED'))
      )
    : 0;

  // Customer contact & navigation visible to Admin always, or to Technician after authorized acceptance
  const techAuthorizedForContact =
    mode === 'admin' ||
    (mode === 'technician' &&
      c != null &&
      !['NEW', 'PENDING_ASSIGNMENT', 'TECHNICIAN_ASSIGNED', 'REJECTED'].includes(c.status));

  const mapsUrl = c
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.address}${c.serviceAreaName ? `, ${c.serviceAreaName}` : ''}`)}`
    : '#';

  const canCancel =
    c != null &&
    (mode === 'customer' || mode === 'admin') &&
    !['COMPLETED', 'CANCELLED', 'REJECTED', 'WORK_COMPLETED'].includes(c.status);

  const freeCancelHours = catalog?.settings.FREE_CANCELLATION_HOURS || '2';
  const cancelFeePct = catalog?.settings.CANCELLATION_FEE_PERCENT || '15';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <h2 className="truncate font-display text-lg font-bold text-slate-900">
              {c ? c.complaintNumber : 'Complaint Details'}
            </h2>
            {c && (
              <p className="mt-0.5 text-xs text-slate-500">
                <span className={`font-semibold ${statusTextColor(c.status)}`}>{humanStatus(c.status)}</span>
                <span className="mx-2">·</span>
                <span>{c.serviceTypeName}</span>
                <span className="mx-2">·</span>
                <span className="tabular-nums">{formatDateTime(c.createdAt)}</span>
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadDetail}
              disabled={loading}
              className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              title="Refresh live status"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {c && (
              <button
                onClick={() => setShowInvoice(!showInvoice)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" />
                {showInvoice ? 'Back to Details' : 'Invoice'}
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {loading && !data ? (
            <div className="py-12 text-center text-sm text-slate-500">Loading complaint record...</div>
          ) : !c ? (
            <div className="py-12 text-center text-sm text-slate-500">Complaint not found.</div>
          ) : showInvoice ? (
            /* Printable Invoice Receipt View */
            <div className="mx-auto max-w-2xl rounded-lg border border-slate-200 bg-white p-8 space-y-6">
              <div className="flex items-start justify-between border-b border-slate-200 pb-5">
                <div>
                  <h3 className="font-display text-xl font-bold text-navy-900">
                    {catalog?.settings.COMPANY_NAME || 'AeroCool AC Services Pvt. Ltd.'}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">{catalog?.settings.COMPANY_ADDRESS || 'SG Highway, Ahmedabad'}</p>
                  <p className="text-xs text-slate-500">GSTIN: {catalog?.settings.COMPANY_GSTIN || '24AABCA9876K1Z5'}</p>
                </div>
                <div className="text-right">
                  <div className="text-xs font-semibold text-slate-500">TAX INVOICE</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-900">{c.complaintNumber}</div>
                  <div className="text-xs text-slate-500 tabular-nums">{formatDateTime(c.createdAt)}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs font-semibold text-slate-500">Billed To</div>
                  <div className="mt-1 font-semibold text-slate-900">{c.customerName}</div>
                  <div className="text-xs text-slate-600">{c.address}</div>
                  <div className="text-xs text-slate-600 tabular-nums">{c.mobile}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-semibold text-slate-500">Service Details</div>
                  <div className="mt-1 font-semibold text-slate-900">{c.serviceTypeName}</div>
                  <div className="text-xs text-slate-600">
                    {c.acBrandName} · {c.acTypeName}
                  </div>
                  <div className="text-xs text-slate-600">Technician: {c.technicianName || 'Pending'}</div>
                </div>
              </div>
              <table className="w-full text-sm border-t border-b border-slate-200">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                    <th className="py-2 font-medium">Description</th>
                    <th className="py-2 text-right font-medium">Qty</th>
                    <th className="py-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-2.5 text-slate-900">{c.serviceTypeName} (Base Charge)</td>
                    <td className="py-2.5 text-right tabular-nums">1</td>
                    <td className="py-2.5 text-right tabular-nums font-medium">{formatINR(c.baseCharge)}</td>
                  </tr>
                  {data.partsUsed.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 text-slate-700">{p.partName}</td>
                      <td className="py-2.5 text-right tabular-nums">{p.quantity}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatINR(p.totalPrice)}</td>
                    </tr>
                  ))}
                  {Number(c.additionalCharges) > 0 && (
                    <tr>
                      <td className="py-2.5 text-slate-700">
                        Additional Service Charges
                        {data.workDetails?.additionalChargeReason ? ` (${data.workDetails.additionalChargeReason})` : ''}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">1</td>
                      <td className="py-2.5 text-right tabular-nums">{formatINR(c.additionalCharges)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
              {data.payments.length > 0 && (
                <div className="space-y-1.5 text-xs">
                  <div className="font-semibold text-slate-500">Payment References</div>
                  {data.payments.map((p) => (
                    <div key={p.id} className="flex justify-between text-slate-700">
                      <span className="font-mono">
                        {p.paymentNumber} · {humanStatus(p.paymentMode)} ({p.transactionRef || '—'})
                      </span>
                      <span className={`font-semibold tabular-nums ${statusTextColor(p.status)}`}>
                        {formatINR(p.amount)} · {humanStatus(p.status)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <div className="text-xs text-slate-600">
                  Payment Status:{' '}
                  <span className={`font-semibold ${statusTextColor(c.paymentStatus)}`}>{humanStatus(c.paymentStatus)}</span>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">Grand Total</div>
                  <div className="font-display text-2xl font-bold text-slate-900 tabular-nums">{formatINR(c.totalAmount)}</div>
                </div>
              </div>
              <div className="flex justify-end gap-2 print:hidden">
                <button
                  onClick={() => window.print()}
                  className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                >
                  Print / Save PDF Receipt
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Cancelled banner */}
              {c.status === 'CANCELLED' && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                  <Ban className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <div className="font-semibold">Complaint Cancelled</div>
                    {c.cancellationReason && <div className="mt-0.5">Reason: {c.cancellationReason}</div>}
                  </div>
                </div>
              )}

              {/* 8-Step Lifecycle Progress Bar */}
              {!['CANCELLED', 'REJECTED'].includes(c.status) && (
                <div className="overflow-x-auto pb-1">
                  <div className="grid min-w-[640px] grid-cols-8 gap-1">
                    {LIFECYCLE_STEPS.map((step, i) => {
                      const done = i <= activeStepIdx;
                      return (
                        <div key={step.key} className="space-y-1.5">
                          <div className={`h-1.5 rounded-full ${done ? 'bg-navy-800' : 'bg-slate-200'}`} />
                          <div className={`text-[11px] font-medium ${done ? 'text-navy-900' : 'text-slate-400'}`}>
                            {step.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Summary Grid */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3 border-t border-b border-slate-100 py-4">
                <div className="space-y-1.5 text-sm">
                  <div className="text-xs font-semibold text-slate-500">Customer & Location</div>
                  <div className="font-semibold text-slate-900">{c.customerName}</div>
                  {techAuthorizedForContact || mode === 'customer' ? (
                    <div className="text-xs text-slate-600 tabular-nums">{c.mobile}</div>
                  ) : (
                    <div className="text-xs text-amber-700">Contact unlocks after accepting request</div>
                  )}
                  <div className="text-xs text-slate-600 leading-relaxed">
                    {c.address}
                    {c.serviceAreaName ? ` (${c.serviceAreaName})` : ''}
                  </div>
                  <div className="flex items-center gap-1 text-xs text-slate-500">
                    <Clock className="h-3 w-3" />
                    <span>
                      {c.preferredDate} · {c.preferredTime}
                    </span>
                  </div>
                  {techAuthorizedForContact && (
                    <div className="flex flex-wrap gap-2 pt-1.5">
                      <a
                        href={`tel:${c.mobile}`}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Phone className="h-3 w-3" /> Call
                      </a>
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-navy-200 bg-navy-50 px-2.5 py-1 text-[11px] font-medium text-navy-800 hover:bg-navy-100"
                      >
                        <Navigation className="h-3 w-3" /> Navigate
                      </a>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 text-sm">
                  <div className="text-xs font-semibold text-slate-500">Unit & Assigned Technician</div>
                  <div className="font-medium text-slate-900">
                    {c.acBrandName} · {c.acTypeName}
                  </div>
                  <div className="text-xs text-slate-600">{c.description}</div>
                  <div className="pt-1.5 text-xs text-slate-700 space-y-1">
                    <div>
                      Technician:{' '}
                      <span className="font-semibold text-slate-900">
                        {c.technicianName ? c.technicianName : 'Not Assigned'}
                      </span>
                      {c.technicianCode && (
                        <span className="ml-1 font-mono text-[11px] text-slate-500">({c.technicianCode})</span>
                      )}
                    </div>
                    {c.technicianName && (
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                        {c.technicianRating && (
                          <span className="inline-flex items-center gap-0.5 text-amber-700 font-medium tabular-nums">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                            {Number(c.technicianRating).toFixed(1)}
                          </span>
                        )}
                        {c.technicianMobile && (
                          <a href={`tel:${c.technicianMobile}`} className="inline-flex items-center gap-1 text-navy-700 hover:underline tabular-nums">
                            <Phone className="h-3 w-3" />
                            {c.technicianMobile}
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 text-sm">
                  <div className="text-xs font-semibold text-slate-500">Financial Snapshot</div>
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>Base Service</span>
                    <span className="tabular-nums font-medium">{formatINR(c.baseCharge)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>Additional / Parts</span>
                    <span className="tabular-nums font-medium">
                      {formatINR(Number(c.additionalCharges) + Number(c.partsCharge))}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 pt-1.5 text-sm font-bold text-slate-900">
                    <span>Total Amount</span>
                    <span className="tabular-nums">{formatINR(c.totalAmount)}</span>
                  </div>
                  {mode !== 'customer' && (
                    <div className="flex justify-between text-xs text-emerald-700">
                      <span>Technician Share</span>
                      <span className="tabular-nums font-semibold">{formatINR(c.technicianAmount)}</span>
                    </div>
                  )}
                  {mode === 'admin' && (
                    <div className="flex justify-between text-xs text-navy-700">
                      <span>Platform Margin</span>
                      <span className="tabular-nums font-semibold">{formatINR(c.platformAmount)}</span>
                    </div>
                  )}
                  <div className="text-xs pt-1">
                    Payment:{' '}
                    <span className={`font-semibold ${statusTextColor(c.paymentStatus)}`}>{humanStatus(c.paymentStatus)}</span>
                  </div>
                  {c.customerConfirmed && (
                    <div className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> Customer confirmed completion
                    </div>
                  )}
                </div>
              </div>

              {/* Live Google Maps Location & Route ETA Panel */}
              {(mode === 'admin' || mode === 'customer' || techAuthorizedForContact) && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-500">Live Service Location & Route ETA</div>
                  <ServiceMapPanel
                    customerAddress={`${c.address}${c.serviceAreaName ? `, ${c.serviceAreaName}` : ''}`}
                    customerLat={c.addressLat}
                    customerLng={c.addressLng}
                    technicianName={c.technicianName}
                    technicianLat={c.technicianLat}
                    technicianLng={c.technicianLng}
                    heightClass="h-56"
                  />
                </div>
              )}

              {/* Customer Confirmation Banner (always available when work is done and unconfirmed) */}
              {mode === 'customer' && c.status === 'WORK_COMPLETED' && !c.customerConfirmed && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                  <div className="text-xs text-emerald-900">
                    <div className="font-semibold">Technician marked work as completed</div>
                    <p className="mt-0.5 text-emerald-800">Please confirm once you have inspected the AC unit and cooling performance.</p>
                  </div>
                  <button
                    disabled={busy}
                    onClick={() =>
                      act(
                        () => authFetch(`/api/complaints/${c.id}/confirm`, { method: 'POST' }),
                        'Thank you! Work completion confirmed.'
                      )
                    }
                    className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    Confirm Work Completed
                  </button>
                </div>
              )}

              {/* Admin Assignment Panel */}
              {mode === 'admin' && !['COMPLETED', 'CANCELLED'].includes(c.status) && (
                <div className="rounded-lg bg-slate-50 p-4 space-y-3 border border-slate-200">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <UserCheck className="h-4 w-4 text-navy-700" />
                    Technician Assignment
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      disabled={busy}
                      onClick={() =>
                        act(
                          () =>
                            authFetch(`/api/complaints/${c.id}/assign`, {
                              method: 'POST',
                              body: JSON.stringify({ mode: 'AUTO' }),
                            }),
                          'Auto-assignment engine executed.'
                        )
                      }
                      className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      Run Auto Assignment
                    </button>
                    <select
                      value={selectedTechId}
                      onChange={(e) => setSelectedTechId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                    >
                      <option value="">Select technician manually...</option>
                      {technicians.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.fullName} · {t.status} · Load {t.activeJobs}/{t.maxActiveJobs}
                        </option>
                      ))}
                    </select>
                    <button
                      disabled={busy || !selectedTechId}
                      onClick={() =>
                        act(
                          () =>
                            authFetch(`/api/complaints/${c.id}/assign`, {
                              method: 'POST',
                              body: JSON.stringify({ mode: 'MANUAL', technicianId: Number(selectedTechId) }),
                            }),
                          'Technician manually assigned.'
                        )
                      }
                      className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                    >
                      Assign Selected
                    </button>
                  </div>
                </div>
              )}

              {/* Technician Action Workflow */}
              {(mode === 'technician' || mode === 'admin') && !['COMPLETED', 'CANCELLED'].includes(c.status) && (
                <div className="space-y-4 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Wrench className="h-4 w-4 text-navy-700" />
                      Field Operations & Status Progression
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {c.status === 'TECHNICIAN_ASSIGNED' && (
                        <>
                          <button
                            disabled={busy}
                            onClick={() =>
                              act(
                                () =>
                                  authFetch(`/api/complaints/${c.id}/respond`, {
                                    method: 'POST',
                                    body: JSON.stringify({ decision: 'ACCEPT' }),
                                  }),
                                'Job request accepted. Customer contact & navigation unlocked.'
                              )
                            }
                            className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            Accept Request
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => setShowRejectBox(!showRejectBox)}
                            className="rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            Reject Request
                          </button>
                        </>
                      )}
                      {c.status === 'TECHNICIAN_ACCEPTED' && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            act(
                              () =>
                                authFetch(`/api/complaints/${c.id}/status`, {
                                  method: 'POST',
                                  body: JSON.stringify({ status: 'TECHNICIAN_ON_THE_WAY' }),
                                }),
                              'Status updated to On The Way.'
                            )
                          }
                          className="rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                        >
                          Mark On The Way
                        </button>
                      )}
                      {c.status === 'TECHNICIAN_ON_THE_WAY' && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            act(
                              () =>
                                authFetch(`/api/complaints/${c.id}/status`, {
                                  method: 'POST',
                                  body: JSON.stringify({ status: 'TECHNICIAN_ARRIVED' }),
                                }),
                              'Marked Arrived at customer location.'
                            )
                          }
                          className="rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                        >
                          Mark Arrived
                        </button>
                      )}
                      {c.status === 'TECHNICIAN_ARRIVED' && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            act(
                              () =>
                                authFetch(`/api/complaints/${c.id}/status`, {
                                  method: 'POST',
                                  body: JSON.stringify({ status: 'WORK_STARTED' }),
                                }),
                              'Work started.'
                            )
                          }
                          className="rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                        >
                          Start Work
                        </button>
                      )}
                      {c.status === 'WORK_STARTED' && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            act(
                              () =>
                                authFetch(`/api/complaints/${c.id}/status`, {
                                  method: 'POST',
                                  body: JSON.stringify({ status: 'WORK_COMPLETED' }),
                                }),
                              'Work marked completed.'
                            )
                          }
                          className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          Complete Work
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Reject Reason Inline Panel */}
                  {showRejectBox && c.status === 'TECHNICIAN_ASSIGNED' && (
                    <div className="flex flex-wrap items-end gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3">
                      <div className="min-w-[240px] flex-1">
                        <label className="mb-1 block text-xs font-medium text-rose-800">Reason for rejection</label>
                        <input
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Enter reason..."
                          className="w-full rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs"
                        />
                      </div>
                      <button
                        disabled={busy || !rejectReason.trim()}
                        onClick={() =>
                          act(
                            () =>
                              authFetch(`/api/complaints/${c.id}/respond`, {
                                method: 'POST',
                                body: JSON.stringify({ decision: 'REJECT', reason: rejectReason.trim() }),
                              }),
                            'Request rejected and auto-reassigned to next available technician.'
                          )
                        }
                        className="rounded-lg bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                      >
                        Confirm Reject
                      </button>
                    </div>
                  )}

                  {/* Diagnosis, Work & Parts Form */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Diagnosis</label>
                      <textarea
                        rows={2}
                        value={diagnosis}
                        onChange={(e) => setDiagnosis(e.target.value)}
                        placeholder="Low gas pressure, clogged coil fins..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-navy-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Work Performed</label>
                      <textarea
                        rows={2}
                        value={workPerformed}
                        onChange={(e) => setWorkPerformed(e.target.value)}
                        placeholder="Jet washed indoor/outdoor unit, checked amps..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-navy-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Service Remarks (optional)</label>
                      <input
                        value={serviceRemarks}
                        onChange={(e) => setServiceRemarks(e.target.value)}
                        placeholder="Filter condition, cooling temperature reading..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-navy-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Additional Charge Reason</label>
                      <input
                        value={additionalChargeReason}
                        onChange={(e) => setAdditionalChargeReason(e.target.value)}
                        placeholder="e.g., Extra copper piping / height mounting"
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-navy-700 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Additional Charge (₹)</label>
                      <input
                        type="number"
                        min={0}
                        value={additionalCharges}
                        onChange={(e) => setAdditionalCharges(e.target.value)}
                        className="w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Add Spare Part</label>
                      <select
                        value={selectedPartId}
                        onChange={(e) => setSelectedPartId(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      >
                        <option value="">Choose part...</option>
                        {catalog?.spareParts.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.name} ({formatINR(sp.unitPrice)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={partQty}
                      onChange={(e) => setPartQty(e.target.value)}
                      className="w-16 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const sp = catalog?.spareParts.find((p) => p.id === Number(selectedPartId));
                        if (!sp) return;
                        setPartsDraft((prev) => [
                          ...prev.filter((x) => x.sparePartId !== sp.id),
                          { sparePartId: sp.id, name: sp.name, quantity: Number(partQty) || 1, unitPrice: Number(sp.unitPrice) },
                        ]);
                        setSelectedPartId('');
                        setPartQty('1');
                      }}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      + Add Part
                    </button>
                    <button
                      disabled={busy || !diagnosis.trim() || !workPerformed.trim()}
                      onClick={() =>
                        act(
                          () =>
                            authFetch(`/api/complaints/${c.id}/work-details`, {
                              method: 'POST',
                              body: JSON.stringify({
                                diagnosis,
                                workPerformed,
                                serviceRemarks,
                                additionalCharges: Number(additionalCharges) || 0,
                                additionalChargeReason,
                                parts: partsDraft.map((p) => ({ sparePartId: p.sparePartId, quantity: p.quantity })),
                              }),
                            }),
                          'Work details and parts saved.'
                        )
                      }
                      className="ml-auto rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      Save Work Details
                    </button>
                  </div>

                  {partsDraft.length > 0 && (
                    <div className="flex flex-wrap gap-3 text-xs text-slate-700">
                      {partsDraft.map((p) => (
                        <span key={p.sparePartId} className="inline-flex items-center gap-1.5 border-b border-slate-300 pb-0.5">
                          {p.name} × {p.quantity} ({formatINR(p.unitPrice * p.quantity)})
                          <button
                            onClick={() => setPartsDraft((prev) => prev.filter((x) => x.sparePartId !== p.sparePartId))}
                            className="text-rose-600 hover:text-rose-800"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Photo Uploads */}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" />
                      Upload Before Photo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && handlePhotoUpload('BEFORE', e.target.files[0])}
                      />
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" />
                      Upload After Photo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && handlePhotoUpload('AFTER', e.target.files[0])}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Read-only Diagnosis Summary for Customer */}
              {mode === 'customer' && data.workDetails && (
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs">
                  <div className="font-semibold text-slate-700">Technician Diagnosis & Work Summary</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <span className="text-slate-500">Diagnosis:</span>
                      <div className="mt-0.5 text-slate-800">{data.workDetails.diagnosis || '—'}</div>
                    </div>
                    <div>
                      <span className="text-slate-500">Work Performed:</span>
                      <div className="mt-0.5 text-slate-800">{data.workDetails.workPerformed || '—'}</div>
                    </div>
                  </div>
                  {data.partsUsed.length > 0 && (
                    <div className="pt-1 text-slate-700">
                      <span className="text-slate-500">Parts Used:</span>{' '}
                      {data.partsUsed.map((p) => `${p.partName} × ${p.quantity} (${formatINR(p.totalPrice)})`).join(', ')}
                    </div>
                  )}
                </div>
              )}

              {/* Payment Collection */}
              {c.paymentStatus !== 'VERIFIED' && c.paymentStatus !== 'PAID' && !['CANCELLED', 'REJECTED'].includes(c.status) && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <CreditCard className="h-4 w-4 text-navy-700" />
                      Payment Collection ({formatINR(c.totalAmount)})
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      value={payMode}
                      onChange={(e) => setPayMode(e.target.value as 'ONLINE' | 'CASH' | 'UPI')}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="ONLINE">Pay Online (Razorpay Checkout)</option>
                      <option value="UPI">UPI Transfer (Manual Reference)</option>
                      {mode !== 'customer' && <option value="CASH">Cash Payment</option>}
                    </select>
                    {payMode === 'UPI' && (
                      <input
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        placeholder="UPI reference / UTR number"
                        className="w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    )}
                    {payMode === 'ONLINE' ? (
                      <button
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setError('');
                          setNotice('');
                          try {
                            const result = await launchRazorpayCheckout({
                              complaintId: c.id,
                              complaintNumber: c.complaintNumber,
                              amountRupees: Number(c.totalAmount),
                              customerName: c.customerName ?? undefined,
                              customerContact: c.mobile ?? undefined,
                              description: `${c.serviceTypeName} · ${c.complaintNumber}`,
                            });
                            if (result.status === 'verified') {
                              setNotice(result.message);
                              await loadDetail();
                              onUpdated();
                            } else if (result.status === 'dismissed') {
                              setNotice(result.message);
                            } else {
                              setError(result.message);
                            }
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Unable to start Razorpay checkout.');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                      >
                        {busy ? 'Opening Checkout...' : `Pay ${formatINR(c.totalAmount)} with Razorpay`}
                      </button>
                    ) : (
                      <button
                        disabled={busy}
                        onClick={() =>
                          act(
                            () =>
                              authFetch('/api/payments/record', {
                                method: 'POST',
                                body: JSON.stringify({
                                  complaintId: c.id,
                                  paymentMode: payMode,
                                  amount: Number(c.totalAmount),
                                  transactionRef: payRef || undefined,
                                  idempotencyKey: `CMP-${c.id}-${payMode}-${Date.now()}`,
                                }),
                              }),
                            payMode === 'CASH'
                              ? 'Cash payment recorded & technician commission credited.'
                              : 'UPI payment submitted for server/admin verification.'
                          )
                        }
                        className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                      >
                        {payMode === 'CASH' ? 'Record Cash Payment' : 'Submit UPI Reference'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Payment History for this Complaint */}
              {data.payments.length > 0 && (
                <div className="border-t border-slate-100 pt-4 space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    <Receipt className="h-3.5 w-3.5" /> Payment Records
                  </h4>
                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
                    {data.payments.map((p) => (
                      <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <div>
                          <span className="font-mono font-semibold text-navy-800">{p.paymentNumber}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="text-slate-700">{humanStatus(p.paymentMode)}</span>
                          {p.transactionRef && <span className="ml-2 font-mono text-[11px] text-slate-500">Ref: {p.transactionRef}</span>}
                        </div>
                        <div className="flex items-center gap-3 tabular-nums">
                          <span className="font-semibold text-slate-900">{formatINR(p.amount)}</span>
                          <span className={`font-semibold ${statusTextColor(p.status)}`}>{humanStatus(p.status)}</span>
                          <span className="text-slate-400">{formatDateTime(p.createdAt)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Cancel Complaint Action (Customer / Admin) */}
              {canCancel && (
                <div className="border-t border-slate-100 pt-4">
                  {!showCancelBox ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] text-slate-500">
                        Free cancellation up to {freeCancelHours} hour(s) before the slot ({cancelFeePct}% fee may apply afterwards).
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowCancelBox(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        <Ban className="h-3.5 w-3.5" /> Cancel Complaint
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 space-y-2">
                      <label className="block text-xs font-semibold text-rose-900">Cancellation Reason</label>
                      <textarea
                        rows={2}
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Please let us know why you want to cancel this booking..."
                        className="w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowCancelBox(false)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                        >
                          Keep Booking
                        </button>
                        <button
                          type="button"
                          disabled={busy || cancelReason.trim().length < 3}
                          onClick={() =>
                            act(
                              () =>
                                authFetch(`/api/complaints/${c.id}/cancel`, {
                                  method: 'POST',
                                  body: JSON.stringify({ reason: cancelReason.trim() }),
                                }),
                              'Complaint cancelled.'
                            )
                          }
                          className="rounded-lg bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                        >
                          Confirm Cancellation
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Feedback Form */}
              {data.feedback ? (
                <div className="border-t border-slate-100 pt-4">
                  <h4 className="text-xs font-semibold text-slate-500">Customer Feedback</h4>
                  <div className="mt-1.5 flex items-center gap-4">
                    <div className="flex items-center gap-1 text-amber-500">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star key={idx} className={`h-4 w-4 ${idx < data.feedback!.rating ? 'fill-amber-400' : 'text-slate-200'}`} />
                      ))}
                      <span className="ml-1.5 text-xs font-semibold text-slate-900 tabular-nums">
                        Service {data.feedback.rating}/5
                      </span>
                    </div>
                    <span className="text-xs text-slate-600 tabular-nums">
                      Technician: <strong>{data.feedback.technicianRating}/5</strong>
                    </span>
                  </div>
                  {data.feedback.comments && <p className="mt-1 text-sm text-slate-700">{data.feedback.comments}</p>}
                </div>
              ) : (
                mode === 'customer' &&
                ['COMPLETED', 'WORK_COMPLETED'].includes(c.status) &&
                c.assignedTechnicianId && (
                  <div className="border-t border-slate-100 pt-4 space-y-3">
                    <h4 className="text-sm font-semibold text-slate-900">Rate Your Service Experience</h4>
                    <div className="flex flex-wrap items-center gap-6">
                      <div>
                        <span className="block text-xs text-slate-500 mb-1">Overall Service</span>
                        <div className="flex gap-1">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button key={n} onClick={() => setRating(n)} className="p-0.5">
                              <Star className={`h-5 w-5 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <span className="block text-xs text-slate-500 mb-1">Technician Rating</span>
                        <div className="flex gap-1">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button key={n} onClick={() => setTechRating(n)} className="p-0.5">
                              <Star className={`h-5 w-5 ${n <= techRating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={feedbackComments}
                      onChange={(e) => setFeedbackComments(e.target.value)}
                      placeholder="Share your experience with the AC service and technician..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <button
                      disabled={busy}
                      onClick={() =>
                        act(
                          () =>
                            authFetch(`/api/complaints/${c.id}/feedback`, {
                              method: 'POST',
                              body: JSON.stringify({ rating, technicianRating: techRating, comments: feedbackComments }),
                            }),
                          'Thank you for your feedback!'
                        )
                      }
                      className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                    >
                      Submit Feedback
                    </button>
                  </div>
                )
              )}

              {/* Assignment Attempts (Admin view) */}
              {mode === 'admin' && data.assignments.length > 0 && (
                <div className="border-t border-slate-100 pt-4 space-y-2">
                  <h4 className="text-xs font-semibold text-slate-500">Assignment History</h4>
                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
                    {data.assignments.map((a) => (
                      <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <div>
                          <span className="font-semibold text-slate-900">{a.technicianName}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="text-slate-600">Attempt #{a.attemptNumber} ({a.assignmentType})</span>
                          {a.rejectionReason && <span className="ml-2 text-rose-700">Reason: {a.rejectionReason}</span>}
                        </div>
                        <div className="flex items-center gap-3 tabular-nums">
                          {Number(a.score) > 0 && <span className="text-slate-500">Score {Number(a.score).toFixed(1)}</span>}
                          <span className={`font-semibold ${statusTextColor(a.status)}`}>{humanStatus(a.status)}</span>
                          <span className="text-slate-400">{formatDateTime(a.createdAt)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Attachments gallery */}
              {data.attachments.length > 0 && (
                <div className="border-t border-slate-100 pt-4">
                  <h4 className="mb-3 text-xs font-semibold text-slate-500">Photos & Documents</h4>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {data.attachments.map((att) => (
                      <div key={att.id} className="overflow-hidden rounded-lg border border-slate-200">
                        <img
                          src={att.dataUrl}
                          alt={att.fileName}
                          referrerPolicy="no-referrer"
                          className="h-24 w-full object-cover"
                        />
                        <div className="px-2 py-1.5 text-[11px] text-slate-600 truncate">
                          {humanStatus(att.attachmentType)} · {att.fileName}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Timeline */}
              <div className="border-t border-slate-100 pt-4">
                <h4 className="mb-3 text-xs font-semibold text-slate-500">Complaint Timeline</h4>
                <div className="space-y-2.5">
                  {data.timeline.map((t) => (
                    <div key={t.id} className="flex items-start justify-between gap-4 border-b border-slate-100 pb-2 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900">{humanStatus(t.toStatus)}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="text-slate-600">{t.notes}</span>
                      </div>
                      <div className="shrink-0 text-right text-slate-500 tabular-nums">
                        {t.changedByName} · {formatDateTime(t.createdAt)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
