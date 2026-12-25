import React, { useEffect, useState } from 'react';
import { Check, X, RotateCcw, Plus, Search, RefreshCcw } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatINR, formatDateTime, humanStatus, statusTextColor } from '../lib/format.ts';
import type { TechnicianItem } from '../types/erp.ts';
import { Pagination } from './Pagination.tsx';

interface Props {
  view: 'payments' | 'wallets' | 'penalties' | 'settlements';
  technicians: TechnicianItem[];
  onRefresh: () => void;
}

interface PaymentRow {
  id: number;
  paymentNumber: string;
  complaintId: number;
  complaintNumber: string;
  customerName: string;
  technicianName: string;
  amount: string;
  paymentMode: string;
  transactionRef: string;
  status: string;
  createdAt: string;
}

interface RefundRow {
  id: number;
  paymentId: number;
  complaintId: number;
  amount: string;
  reason: string;
  refundRef: string;
  status: string;
  createdAt: string;
}

interface WebhookRow {
  id: number;
  provider: string;
  eventId: string;
  eventType: string;
  signatureValid: boolean;
  processed: boolean;
  createdAt: string;
}

interface WalletRow {
  technicianId: number;
  employeeCode: string;
  fullName: string;
  currentBalance: string;
  totalCredit: string;
  totalDebit: string;
  totalCommission: string;
  totalPenalties: string;
  cashInHand: string;
  onlineCollected: string;
}

interface LedgerTxRow {
  id: number;
  transactionNumber: string;
  transactionType: string;
  creditAmount: string;
  debitAmount: string;
  previousBalance: string;
  newBalance: string;
  referenceNumber: string;
  remarks: string;
  createdAt: string;
}

interface PenaltyRow {
  id: number;
  penaltyNumber: string;
  technicianName: string;
  complaintNumber: string | null;
  penaltyType: string;
  amount: string;
  reason: string;
  status: string;
  reversalReason: string | null;
  createdAt: string;
}

interface SettlementRow {
  id: number;
  settlementNumber: string;
  technicianName: string;
  amount: string;
  paymentMode: string;
  referenceNumber: string;
  status: string;
  remarks: string;
  createdAt: string;
}

export function AdminFinance({ view, technicians, onRefresh }: Props) {
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Payments state
  const [payTab, setPayTab] = useState<'all' | 'online' | 'cash' | 'refunds' | 'webhooks'>('all');
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [payTotal, setPayTotal] = useState(0);
  const [payPage, setPayPage] = useState(1);
  const [payLimit, setPayLimit] = useState(20);
  const [payStatus, setPayStatus] = useState('ALL');
  const [paySearch, setPaySearch] = useState('');
  const [refunds, setRefunds] = useState<RefundRow[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRow[]>([]);
  const [showRecordPay, setShowRecordPay] = useState(false);
  const [payForm, setPayForm] = useState({ complaintId: '', paymentMode: 'ONLINE', amount: 1000, transactionRef: '', remarks: '' });
  const [refundTarget, setRefundTarget] = useState<PaymentRow | null>(null);
  const [refundForm, setRefundForm] = useState({ amount: 0, reason: '' });

  // Wallets state
  const [wallets, setWallets] = useState<WalletRow[]>([]);
  const [walletSearch, setWalletSearch] = useState('');
  const [selectedTechLedger, setSelectedTechLedger] = useState<{ id: number; name: string } | null>(null);
  const [ledgerTx, setLedgerTx] = useState<LedgerTxRow[]>([]);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerType, setLedgerType] = useState('ALL');
  const [adjustForm, setAdjustForm] = useState({ type: 'CREDIT' as 'CREDIT' | 'DEBIT', amount: 0, remarks: '' });

  // Penalties state
  const [penalties, setPenalties] = useState<PenaltyRow[]>([]);
  const [penTotal, setPenTotal] = useState(0);
  const [penPage, setPenPage] = useState(1);
  const [penLimit, setPenLimit] = useState(20);
  const [penStatus, setPenStatus] = useState('ALL');
  const [penType, setPenType] = useState('ALL');
  const [penSearch, setPenSearch] = useState('');
  const [penaltyRules, setPenaltyRules] = useState<Array<{ id: number; name: string; penaltyType: string; amount: string }>>([]);
  const [showAddPenalty, setShowAddPenalty] = useState(false);
  const [penForm, setPenForm] = useState({ technicianId: '', penaltyRuleId: '', penaltyType: 'LATE_ARRIVAL', amount: 150, reason: '', autoApprove: true });
  const [reverseTarget, setReverseTarget] = useState<PenaltyRow | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  // Settlements state
  const [settlements, setSettlements] = useState<SettlementRow[]>([]);
  const [stlTotal, setStlTotal] = useState(0);
  const [stlPage, setStlPage] = useState(1);
  const [stlLimit, setStlLimit] = useState(20);
  const [stlStatus, setStlStatus] = useState('ALL');
  const [stlMode, setStlMode] = useState('ALL');
  const [stlSearch, setStlSearch] = useState('');
  const [showAddStl, setShowAddStl] = useState(false);
  const [stlForm, setStlForm] = useState({ technicianId: '', amount: 0, paymentMode: 'UPI', referenceNumber: '', remarks: '' });

  const notify = (text: string, type: 'ok' | 'err' = 'ok') => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3500);
  };

  const loadPayments = async (p = payPage) => {
    if (payTab === 'refunds') {
      const res = await authFetch('/api/refunds');
      if (res.ok) setRefunds((await res.json()).refunds ?? []);
      return;
    }
    if (payTab === 'webhooks') {
      const res = await authFetch('/api/payments/webhooks');
      if (res.ok) setWebhooks((await res.json()).webhooks ?? []);
      return;
    }
    const qs = new URLSearchParams({ page: String(p), limit: String(payLimit), status: payStatus });
    if (payTab === 'online') qs.set('mode', 'ONLINE_GROUP');
    else if (payTab === 'cash') qs.set('mode', 'CASH');
    if (paySearch.trim()) qs.set('search', paySearch.trim());
    const res = await authFetch(`/api/payments?${qs.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setPayments(j.payments ?? []);
      setPayTotal(j.total ?? 0);
    }
  };

  const loadWallets = async () => {
    const res = await authFetch('/api/wallets');
    if (res.ok) setWallets((await res.json()).wallets ?? []);
  };

  const loadLedger = async (techId: number, p = ledgerPage, type = ledgerType) => {
    const qs = new URLSearchParams({ page: String(p), limit: '15', type });
    const res = await authFetch(`/api/wallets/${techId}/transactions?${qs.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setLedgerTx(j.transactions ?? []);
      setLedgerTotal(j.total ?? 0);
    }
  };

  const loadPenalties = async (p = penPage) => {
    const qs = new URLSearchParams({ page: String(p), limit: String(penLimit), status: penStatus, type: penType });
    if (penSearch.trim()) qs.set('search', penSearch.trim());
    const res = await authFetch(`/api/penalties?${qs.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setPenalties(j.penalties ?? []);
      setPenTotal(j.total ?? 0);
    }
  };

  const loadSettlements = async (p = stlPage) => {
    const qs = new URLSearchParams({ page: String(p), limit: String(stlLimit), status: stlStatus, mode: stlMode });
    if (stlSearch.trim()) qs.set('search', stlSearch.trim());
    const res = await authFetch(`/api/settlements?${qs.toString()}`);
    if (res.ok) {
      const j = await res.json();
      setSettlements(j.settlements ?? []);
      setStlTotal(j.total ?? 0);
    }
  };

  useEffect(() => {
    if (view === 'payments') loadPayments();
  }, [view, payTab, payPage, payLimit, payStatus]);

  useEffect(() => {
    if (view === 'wallets') loadWallets();
  }, [view]);

  useEffect(() => {
    if (view === 'penalties') {
      loadPenalties();
      authFetch('/api/penalty-rules')
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => { if (j?.rules) setPenaltyRules(j.rules); });
    }
  }, [view, penPage, penLimit, penStatus, penType]);

  useEffect(() => {
    if (view === 'settlements') loadSettlements();
  }, [view, stlPage, stlLimit, stlStatus, stlMode]);

  useEffect(() => {
    if (selectedTechLedger) loadLedger(selectedTechLedger.id, ledgerPage, ledgerType);
  }, [ledgerPage, ledgerType]);

  const banner = notice && (
    <div className={`rounded-lg border px-4 py-2 text-xs ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
      {notice.text}
    </div>
  );

  return (
    <div className="space-y-5">
      {banner}

      {/* ==================== PAYMENTS VIEW ==================== */}
      {view === 'payments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Payment Management & Verification</h2>
              <p className="text-xs text-slate-500">Online payment verification, cash collection, refunds, and webhook logs</p>
            </div>
            <button onClick={() => setShowRecordPay(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Record Payment
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
            {[
              { key: 'all', label: 'All Payments' },
              { key: 'online', label: 'Online Verification' },
              { key: 'cash', label: 'Cash Collection' },
              { key: 'refunds', label: 'Refunds' },
              { key: 'webhooks', label: 'Webhook Logs' },
            ].map((t) => (
              <button
                key={t.key}
                onClick={() => { setPayTab(t.key as typeof payTab); setPayPage(1); }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  payTab === t.key ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {(payTab === 'all' || payTab === 'online' || payTab === 'cash') && (
            <>
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={paySearch}
                    onChange={(e) => setPaySearch(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { setPayPage(1); loadPayments(1); } }}
                    placeholder="Search payment no., complaint, customer, ref..."
                    className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <select value={payStatus} onChange={(e) => { setPayStatus(e.target.value); setPayPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
                  <option value="ALL">All Status</option>
                  <option value="PENDING">Pending Verification</option>
                  <option value="SUCCESS">Success (Collected)</option>
                  <option value="VERIFIED">Verified</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="REFUNDED">Refunded</option>
                </select>
                <button onClick={() => { setPayPage(1); loadPayments(1); }} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">Filter</button>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                        <th className="px-4 py-3">Payment No.</th>
                        <th className="px-4 py-3">Complaint</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Mode</th>
                        <th className="px-4 py-3">Reference</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payments.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono font-semibold text-navy-800">{p.paymentNumber}</td>
                          <td className="px-4 py-3 font-mono text-slate-700">{p.complaintNumber}</td>
                          <td className="px-4 py-3 font-medium text-slate-900">{p.customerName}</td>
                          <td className="px-4 py-3 text-slate-600">{humanStatus(p.paymentMode)}</td>
                          <td className="px-4 py-3 font-mono text-slate-500">{p.transactionRef || '—'}</td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold">{formatINR(p.amount)}</td>
                          <td className={`px-4 py-3 font-semibold ${statusTextColor(p.status)}`}>{humanStatus(p.status)}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex justify-end gap-1.5">
                              {['PENDING', 'SUCCESS'].includes(p.status) && (
                                <button
                                  onClick={async () => {
                                    const res = await authFetch(`/api/payments/${p.id}/verify`, { method: 'POST', body: JSON.stringify({ decision: 'VERIFIED' }) });
                                    if (res.ok) {
                                      await loadPayments();
                                      onRefresh();
                                      notify(`Payment ${p.paymentNumber} verified.`);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                                >
                                  <Check className="h-3 w-3" /> Verify
                                </button>
                              )}
                              {p.status === 'PENDING' && (
                                <button
                                  onClick={async () => {
                                    await authFetch(`/api/payments/${p.id}/verify`, { method: 'POST', body: JSON.stringify({ decision: 'REJECTED' }) });
                                    await loadPayments();
                                    notify(`Payment ${p.paymentNumber} rejected.`);
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-rose-300 px-2 py-1 text-[11px] font-semibold text-rose-700"
                                >
                                  <X className="h-3 w-3" /> Reject
                                </button>
                              )}
                              {['VERIFIED', 'SUCCESS'].includes(p.status) && (
                                <button
                                  onClick={() => {
                                    setRefundTarget(p);
                                    setRefundForm({ amount: Number(p.amount), reason: '' });
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700"
                                >
                                  <RefreshCcw className="h-3 w-3" /> Refund
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {payments.length === 0 && (
                        <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">No payments match this filter.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <Pagination page={payPage} limit={payLimit} total={payTotal} onPageChange={setPayPage} onLimitChange={(l) => { setPayLimit(l); setPayPage(1); }} label="payments" />
              </div>
            </>
          )}

          {payTab === 'refunds' && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead><tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500"><th className="px-4 py-3">Refund Ref</th><th className="px-4 py-3">Payment ID</th><th className="px-4 py-3">Reason</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Date</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {refunds.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-mono font-semibold text-navy-800">{r.refundRef}</td>
                      <td className="px-4 py-3 tabular-nums">#{r.paymentId}</td>
                      <td className="px-4 py-3 text-slate-600">{r.reason}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-rose-700">{formatINR(r.amount)}</td>
                      <td className="px-4 py-3 font-semibold text-emerald-700">{humanStatus(r.status)}</td>
                      <td className="px-4 py-3 text-slate-500 tabular-nums">{formatDateTime(r.createdAt)}</td>
                    </tr>
                  ))}
                  {refunds.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No refunds recorded yet.</td></tr>}
                </tbody>
              </table>
            </div>
          )}

          {payTab === 'webhooks' && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead><tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500"><th className="px-4 py-3">Provider</th><th className="px-4 py-3">Event ID</th><th className="px-4 py-3">Event Type</th><th className="px-4 py-3">Signature</th><th className="px-4 py-3">Processed</th><th className="px-4 py-3">Timestamp</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {webhooks.map((w) => (
                    <tr key={w.id}>
                      <td className="px-4 py-3 font-medium">{w.provider}</td>
                      <td className="px-4 py-3 font-mono text-slate-700">{w.eventId}</td>
                      <td className="px-4 py-3 font-mono text-navy-800">{w.eventType}</td>
                      <td className={`px-4 py-3 font-semibold ${w.signatureValid ? 'text-emerald-700' : 'text-amber-700'}`}>{w.signatureValid ? 'Valid' : 'Unverified'}</td>
                      <td className="px-4 py-3">{w.processed ? 'Yes' : 'Pending'}</td>
                      <td className="px-4 py-3 text-slate-500 tabular-nums">{formatDateTime(w.createdAt)}</td>
                    </tr>
                  ))}
                  {webhooks.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No webhook events received yet.</td></tr>}
                </tbody>
              </table>
            </div>
          )}

          {showRecordPay && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
              <form onSubmit={async (e) => {
                e.preventDefault();
                const res = await authFetch('/api/payments/record', {
                  method: 'POST',
                  body: JSON.stringify({
                    complaintId: Number(payForm.complaintId),
                    paymentMode: payForm.paymentMode,
                    amount: Number(payForm.amount),
                    transactionRef: payForm.transactionRef || undefined,
                    remarks: payForm.remarks || undefined,
                  }),
                });
                const j = await res.json().catch(() => ({}));
                if (!res.ok) { notify(j.error || 'Failed to record payment.', 'err'); return; }
                setShowRecordPay(false);
                await loadPayments();
                onRefresh();
                notify(`Payment ${j.payment?.paymentNumber ?? ''} recorded.`);
              }} className="w-full max-w-md rounded-xl border bg-white p-6 space-y-3 shadow-xl">
                <div className="flex justify-between"><h3 className="font-display font-bold">Record Payment</h3><button type="button" onClick={() => setShowRecordPay(false)}><X className="h-4 w-4" /></button></div>
                <input required type="number" min={1} placeholder="Complaint ID (numeric)" value={payForm.complaintId} onChange={(e) => setPayForm({ ...payForm, complaintId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <select value={payForm.paymentMode} onChange={(e) => setPayForm({ ...payForm, paymentMode: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-2">
                    <option value="ONLINE">Online</option><option value="UPI">UPI</option><option value="CARD">Card</option><option value="BANK_TRANSFER">Bank Transfer</option><option value="CASH">Cash</option>
                  </select>
                  <input required type="number" min={1} placeholder="Amount ₹" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2 tabular-nums" />
                </div>
                <input placeholder="Transaction Ref / UTR (optional)" value={payForm.transactionRef} onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
                <input placeholder="Remarks (optional)" value={payForm.remarks} onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
                <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowRecordPay(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Submit</button></div>
              </form>
            </div>
          )}

          {refundTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
              <form onSubmit={async (e) => {
                e.preventDefault();
                const res = await authFetch(`/api/payments/${refundTarget.id}/refund`, {
                  method: 'POST',
                  body: JSON.stringify(refundForm),
                });
                const j = await res.json().catch(() => ({}));
                if (!res.ok) { notify(j.error || 'Refund failed.', 'err'); return; }
                setRefundTarget(null);
                await loadPayments();
                notify(`Refund ${j.refund?.refundRef ?? ''} processed.`);
              }} className="w-full max-w-md rounded-xl border bg-white p-6 space-y-3 shadow-xl">
                <div className="flex justify-between"><h3 className="font-display font-bold">Refund Payment {refundTarget.paymentNumber}</h3><button type="button" onClick={() => setRefundTarget(null)}><X className="h-4 w-4" /></button></div>
                <input required type="number" min={1} max={Number(refundTarget.amount)} value={refundForm.amount} onChange={(e) => setRefundForm({ ...refundForm, amount: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs tabular-nums" />
                <textarea required placeholder="Refund reason" value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" rows={2} />
                <div className="flex justify-end gap-2"><button type="button" onClick={() => setRefundTarget(null)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-rose-700 px-4 py-1.5 text-xs font-semibold text-white">Process Refund</button></div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ==================== WALLETS VIEW ==================== */}
      {view === 'wallets' && (() => {
        const filteredWallets = wallets.filter((w) => {
          if (!walletSearch.trim()) return true;
          const q = walletSearch.toLowerCase();
          return w.fullName.toLowerCase().includes(q) || w.employeeCode.toLowerCase().includes(q);
        });
        const totalBal = wallets.reduce((a, w) => a + Number(w.currentBalance ?? 0), 0);
        const totalComm = wallets.reduce((a, w) => a + Number(w.totalCommission ?? 0), 0);
        const totalPen = wallets.reduce((a, w) => a + Number(w.totalPenalties ?? 0), 0);
        const totalCash = wallets.reduce((a, w) => a + Number(w.cashInHand ?? 0), 0);

        return (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Technician Wallets & Double-Entry Ledger</h2>
                <p className="text-xs text-slate-500">Every balance update is backed by an immutable atomic ledger transaction.</p>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input value={walletSearch} onChange={(e) => setWalletSearch(e.target.value)} placeholder="Search technician..." className="w-56 rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Total Wallet Balance</div><div className="mt-1 font-display text-lg font-bold tabular-nums text-navy-900">{formatINR(totalBal)}</div></div>
              <div className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Total Commissions</div><div className="mt-1 font-display text-lg font-bold tabular-nums text-emerald-700">{formatINR(totalComm)}</div></div>
              <div className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Total Penalties</div><div className="mt-1 font-display text-lg font-bold tabular-nums text-rose-700">{formatINR(totalPen)}</div></div>
              <div className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Cash Pending Settlement</div><div className="mt-1 font-display text-lg font-bold tabular-nums text-amber-700">{formatINR(totalCash)}</div></div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                    <th className="px-4 py-3">Technician</th>
                    <th className="px-4 py-3 text-right">Total Credit</th>
                    <th className="px-4 py-3 text-right">Total Debit</th>
                    <th className="px-4 py-3 text-right">Commissions</th>
                    <th className="px-4 py-3 text-right">Penalties</th>
                    <th className="px-4 py-3 text-right">Cash In Hand</th>
                    <th className="px-4 py-3 text-right">Current Balance</th>
                    <th className="px-4 py-3 text-right">Ledger</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredWallets.map((w) => (
                    <tr key={w.technicianId} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{w.fullName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{w.employeeCode}</div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{formatINR(w.totalCredit)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-rose-700">{formatINR(w.totalDebit)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatINR(w.totalCommission)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-rose-700">{formatINR(w.totalPenalties)}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium text-amber-700">{formatINR(w.cashInHand)}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-navy-900">{formatINR(w.currentBalance)}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => {
                            setSelectedTechLedger({ id: w.technicianId, name: w.fullName });
                            setLedgerPage(1);
                            setLedgerType('ALL');
                            loadLedger(w.technicianId, 1, 'ALL');
                          }}
                          className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          View Ledger
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedTechLedger && (
              <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900">Ledger History — {selectedTechLedger.name}</h3>
                    <p className="text-xs text-slate-500">Immutable credit/debit transactions with running balance</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select value={ledgerType} onChange={(e) => { setLedgerType(e.target.value); setLedgerPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs">
                      <option value="ALL">All Types</option>
                      <option value="COMMISSION">Commission</option>
                      <option value="PENALTY">Penalty</option>
                      <option value="CASH_COLLECTION">Cash Collection</option>
                      <option value="CASH_SETTLEMENT">Cash Settlement</option>
                      <option value="MANUAL_ADJUSTMENT">Manual Adjustment</option>
                      <option value="REFUND">Refund / Reversal</option>
                    </select>
                    <button onClick={() => setSelectedTechLedger(null)} className="text-xs text-slate-500 hover:text-slate-800">Close</button>
                  </div>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!adjustForm.amount || !adjustForm.remarks.trim()) return;
                    const res = await authFetch(`/api/wallets/${selectedTechLedger.id}/adjust`, {
                      method: 'POST',
                      body: JSON.stringify(adjustForm),
                    });
                    const j = await res.json().catch(() => ({}));
                    if (!res.ok) { notify(j.error || 'Adjustment failed.', 'err'); return; }
                    setAdjustForm({ type: 'CREDIT', amount: 0, remarks: '' });
                    await loadLedger(selectedTechLedger.id, 1, ledgerType);
                    await loadWallets();
                    onRefresh();
                    notify('Manual ledger adjustment posted.');
                  }}
                  className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-5 py-3"
                >
                  <select value={adjustForm.type} onChange={(e) => setAdjustForm({ ...adjustForm, type: e.target.value as 'CREDIT' | 'DEBIT' })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs">
                    <option value="CREDIT">Credit (+)</option>
                    <option value="DEBIT">Debit (−)</option>
                  </select>
                  <input type="number" min={1} placeholder="Amount ₹" value={adjustForm.amount || ''} onChange={(e) => setAdjustForm({ ...adjustForm, amount: Number(e.target.value) })} className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs tabular-nums" />
                  <input required placeholder="Adjustment remark (required)" value={adjustForm.remarks} onChange={(e) => setAdjustForm({ ...adjustForm, remarks: e.target.value })} className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" />
                  <button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Post Adjustment</button>
                </form>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                        <th className="px-4 py-2.5">Tx No.</th>
                        <th className="px-4 py-2.5">Type</th>
                        <th className="px-4 py-2.5 text-right">Credit</th>
                        <th className="px-4 py-2.5 text-right">Debit</th>
                        <th className="px-4 py-2.5 text-right">Prev Bal</th>
                        <th className="px-4 py-2.5 text-right">New Balance</th>
                        <th className="px-4 py-2.5">Remarks</th>
                        <th className="px-4 py-2.5">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ledgerTx.map((tx) => (
                        <tr key={tx.id}>
                          <td className="px-4 py-2.5 font-mono text-navy-800">{tx.transactionNumber}</td>
                          <td className="px-4 py-2.5 font-medium">{humanStatus(tx.transactionType)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">{Number(tx.creditAmount) > 0 ? formatINR(tx.creditAmount) : '—'}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-rose-700">{Number(tx.debitAmount) > 0 ? formatINR(tx.debitAmount) : '—'}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-slate-500">{formatINR(tx.previousBalance)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-semibold">{formatINR(tx.newBalance)}</td>
                          <td className="px-4 py-2.5 text-slate-600">{tx.remarks}</td>
                          <td className="px-4 py-2.5 text-slate-500 tabular-nums">{formatDateTime(tx.createdAt)}</td>
                        </tr>
                      ))}
                      {ledgerTx.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">No ledger entries found.</td></tr>}
                    </tbody>
                  </table>
                </div>
                <Pagination page={ledgerPage} limit={15} total={ledgerTotal} onPageChange={setLedgerPage} label="transactions" />
              </div>
            )}
          </div>
        );
      })()}

      {/* ==================== PENALTIES VIEW ==================== */}
      {view === 'penalties' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Technician Penalties</h2>
              <p className="text-xs text-slate-500">Approved penalties automatically create a debit transaction in the technician wallet ledger.</p>
            </div>
            <button onClick={() => setShowAddPenalty(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Issue Penalty
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input value={penSearch} onChange={(e) => setPenSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { setPenPage(1); loadPenalties(1); } }} placeholder="Search penalty no., technician, reason..." className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs" />
            </div>
            <select value={penStatus} onChange={(e) => { setPenStatus(e.target.value); setPenPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
              <option value="ALL">All Status</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REVERSED">Reversed</option>
            </select>
            <select value={penType} onChange={(e) => { setPenType(e.target.value); setPenPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
              <option value="ALL">All Types</option><option value="LATE_ARRIVAL">Late Arrival</option><option value="REJECTION">Rejection</option><option value="CUSTOMER_COMPLAINT">Customer Complaint</option><option value="CANCELLATION">Cancellation</option><option value="SETTLEMENT_DELAY">Settlement Delay</option><option value="MANUAL">Manual</option>
            </select>
            <button onClick={() => { setPenPage(1); loadPenalties(1); }} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">Filter</button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                    <th className="px-4 py-3">Penalty No.</th>
                    <th className="px-4 py-3">Technician</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {penalties.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono font-semibold text-rose-700">{p.penaltyNumber}</td>
                      <td className="px-4 py-3 font-medium">{p.technicianName}</td>
                      <td className="px-4 py-3 text-slate-600">{humanStatus(p.penaltyType)}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {p.reason}
                        {p.reversalReason && <div className="text-[11px] text-slate-400">Reversed: {p.reversalReason}</div>}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-rose-700">{formatINR(p.amount)}</td>
                      <td className={`px-4 py-3 font-semibold ${statusTextColor(p.status)}`}>{humanStatus(p.status)}</td>
                      <td className="px-4 py-3 text-right">
                        {p.status === 'PENDING' && (
                          <button
                            onClick={async () => {
                              await authFetch(`/api/penalties/${p.id}/approve`, { method: 'POST' });
                              await loadPenalties();
                              onRefresh();
                              notify('Penalty approved & debited from wallet.');
                            }}
                            className="rounded bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            Approve & Debit
                          </button>
                        )}
                        {p.status === 'APPROVED' && (
                          <button
                            onClick={() => { setReverseTarget(p); setReverseReason(''); }}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700"
                          >
                            <RotateCcw className="h-3 w-3" /> Reverse
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {penalties.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">No penalties match this filter.</td></tr>}
                </tbody>
              </table>
            </div>
            <Pagination page={penPage} limit={penLimit} total={penTotal} onPageChange={setPenPage} onLimitChange={(l) => { setPenLimit(l); setPenPage(1); }} label="penalties" />
          </div>

          {showAddPenalty && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await authFetch('/api/penalties', {
                    method: 'POST',
                    body: JSON.stringify({
                      technicianId: Number(penForm.technicianId),
                      penaltyRuleId: penForm.penaltyRuleId ? Number(penForm.penaltyRuleId) : null,
                      penaltyType: penForm.penaltyType,
                      amount: Number(penForm.amount),
                      reason: penForm.reason,
                      autoApprove: penForm.autoApprove,
                    }),
                  });
                  if (res.ok) {
                    setShowAddPenalty(false);
                    await loadPenalties();
                    onRefresh();
                    notify('Penalty created.');
                  } else {
                    notify('Failed to create penalty.', 'err');
                  }
                }}
                className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-3 shadow-xl"
              >
                <div className="flex justify-between"><h3 className="font-display font-bold">Issue Technician Penalty</h3><button type="button" onClick={() => setShowAddPenalty(false)}><X className="h-4 w-4" /></button></div>
                <select required value={penForm.technicianId} onChange={(e) => setPenForm({ ...penForm, technicianId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                  <option value="">Select technician...</option>
                  {technicians.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
                </select>
                {penaltyRules.length > 0 && (
                  <select
                    value={penForm.penaltyRuleId}
                    onChange={(e) => {
                      const rid = e.target.value;
                      const rule = penaltyRules.find((r) => String(r.id) === rid);
                      setPenForm({
                        ...penForm,
                        penaltyRuleId: rid,
                        penaltyType: rule ? rule.penaltyType : penForm.penaltyType,
                        amount: rule ? Number(rule.amount) : penForm.amount,
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="">Preset Rule (optional)</option>
                    {penaltyRules.map((r) => <option key={r.id} value={r.id}>{r.name} ({formatINR(r.amount)})</option>)}
                  </select>
                )}
                <select value={penForm.penaltyType} onChange={(e) => setPenForm({ ...penForm, penaltyType: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                  <option value="LATE_ARRIVAL">Late Arrival Penalty</option>
                  <option value="REJECTION">Complaint Rejection Penalty</option>
                  <option value="CUSTOMER_COMPLAINT">Customer Complaint Penalty</option>
                  <option value="CANCELLATION">Job Cancellation Penalty</option>
                  <option value="SETTLEMENT_DELAY">Cash Settlement Delay Penalty</option>
                  <option value="MANUAL">Manual Penalty</option>
                </select>
                <input required type="number" min={1} value={penForm.amount} onChange={(e) => setPenForm({ ...penForm, amount: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs tabular-nums" />
                <textarea required placeholder="Reason for penalty" value={penForm.reason} onChange={(e) => setPenForm({ ...penForm, reason: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" rows={2} />
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={penForm.autoApprove} onChange={(e) => setPenForm({ ...penForm, autoApprove: e.target.checked })} /> Approve immediately & debit wallet</label>
                <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowAddPenalty(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Submit Penalty</button></div>
              </form>
            </div>
          )}

          {reverseTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
              <form onSubmit={async (e) => {
                e.preventDefault();
                await authFetch(`/api/penalties/${reverseTarget.id}/reverse`, { method: 'POST', body: JSON.stringify({ reason: reverseReason || 'Admin waiver' }) });
                setReverseTarget(null);
                await loadPenalties();
                onRefresh();
                notify('Penalty reversed & refunded to wallet.');
              }} className="w-full max-w-sm rounded-xl border bg-white p-6 space-y-3 shadow-xl">
                <div className="flex justify-between"><h3 className="font-display font-bold">Reverse Penalty {reverseTarget.penaltyNumber}</h3><button type="button" onClick={() => setReverseTarget(null)}><X className="h-4 w-4" /></button></div>
                <textarea required placeholder="Reason for reversal / waiver" value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" rows={2} />
                <div className="flex justify-end gap-2"><button type="button" onClick={() => setReverseTarget(null)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Confirm Reversal</button></div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ==================== CASH SETTLEMENTS VIEW ==================== */}
      {view === 'settlements' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Cash Settlements</h2>
              <p className="text-xs text-slate-500">Record and approve technician cash deposits to reconcile cash-in-hand balances.</p>
            </div>
            <button onClick={() => setShowAddStl(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Record Settlement
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input value={stlSearch} onChange={(e) => setStlSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { setStlPage(1); loadSettlements(1); } }} placeholder="Search settlement no., reference, technician..." className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs" />
            </div>
            <select value={stlStatus} onChange={(e) => { setStlStatus(e.target.value); setStlPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
              <option value="ALL">All Status</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option>
            </select>
            <select value={stlMode} onChange={(e) => { setStlMode(e.target.value); setStlPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
              <option value="ALL">All Modes</option><option value="UPI">UPI</option><option value="BANK_TRANSFER">Bank Transfer</option><option value="CASH_DEPOSIT">Cash Deposit</option>
            </select>
            <button onClick={() => { setStlPage(1); loadSettlements(1); }} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">Filter</button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                    <th className="px-4 py-3">Settlement No.</th>
                    <th className="px-4 py-3">Technician</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {settlements.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono font-semibold text-navy-800">{s.settlementNumber}</td>
                      <td className="px-4 py-3 font-medium">{s.technicianName}</td>
                      <td className="px-4 py-3 text-slate-600">{humanStatus(s.paymentMode)}</td>
                      <td className="px-4 py-3 font-mono text-slate-500">{s.referenceNumber}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">{formatINR(s.amount)}</td>
                      <td className={`px-4 py-3 font-semibold ${statusTextColor(s.status)}`}>{humanStatus(s.status)}</td>
                      <td className="px-4 py-3 text-right">
                        {s.status === 'PENDING' && (
                          <div className="flex justify-end gap-1.5">
                            <button
                              onClick={async () => {
                                await authFetch(`/api/settlements/${s.id}/approve`, { method: 'POST' });
                                await loadSettlements();
                                onRefresh();
                                notify(`Settlement ${s.settlementNumber} approved.`);
                              }}
                              className="rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                            >
                              Approve
                            </button>
                            <button
                              onClick={async () => {
                                await authFetch(`/api/settlements/${s.id}/reject`, { method: 'POST' });
                                await loadSettlements();
                                notify(`Settlement ${s.settlementNumber} rejected.`);
                              }}
                              className="rounded border border-rose-300 px-2 py-1 text-[11px] font-semibold text-rose-700"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {settlements.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">No settlements match this filter.</td></tr>}
                </tbody>
              </table>
            </div>
            <Pagination page={stlPage} limit={stlLimit} total={stlTotal} onPageChange={setStlPage} onLimitChange={(l) => { setStlLimit(l); setStlPage(1); }} label="settlements" />
          </div>

          {showAddStl && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
              <form onSubmit={async (e) => {
                e.preventDefault();
                const res = await authFetch('/api/settlements', {
                  method: 'POST',
                  body: JSON.stringify({ ...stlForm, technicianId: Number(stlForm.technicianId), amount: Number(stlForm.amount) }),
                });
                const j = await res.json().catch(() => ({}));
                if (!res.ok) { notify(j.error || 'Could not record settlement.', 'err'); return; }
                setShowAddStl(false);
                setStlForm({ technicianId: '', amount: 0, paymentMode: 'UPI', referenceNumber: '', remarks: '' });
                await loadSettlements();
                notify(`Settlement ${j.settlement?.settlementNumber ?? ''} submitted.`);
              }} className="w-full max-w-md rounded-xl border bg-white p-6 space-y-3 shadow-xl">
                <div className="flex justify-between"><h3 className="font-display font-bold">Record Cash Settlement</h3><button type="button" onClick={() => setShowAddStl(false)}><X className="h-4 w-4" /></button></div>
                <select required value={stlForm.technicianId} onChange={(e) => setStlForm({ ...stlForm, technicianId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                  <option value="">Select technician...</option>
                  {technicians.map((t) => <option key={t.id} value={t.id}>{t.fullName} (Cash held: {formatINR(t.cashInHand)})</option>)}
                </select>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <select value={stlForm.paymentMode} onChange={(e) => setStlForm({ ...stlForm, paymentMode: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-2">
                    <option value="UPI">UPI</option><option value="BANK_TRANSFER">Bank Transfer</option><option value="CASH_DEPOSIT">Cash Deposit</option>
                  </select>
                  <input required type="number" min={1} placeholder="Amount ₹" value={stlForm.amount || ''} onChange={(e) => setStlForm({ ...stlForm, amount: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2 tabular-nums" />
                </div>
                <input required placeholder="Reference / UTR Number" value={stlForm.referenceNumber} onChange={(e) => setStlForm({ ...stlForm, referenceNumber: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
                <input placeholder="Remarks (optional)" value={stlForm.remarks} onChange={(e) => setStlForm({ ...stlForm, remarks: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
                <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowAddStl(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button><button type="submit" className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Submit Settlement</button></div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
