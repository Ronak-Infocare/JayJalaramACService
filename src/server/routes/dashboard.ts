import { Router } from 'express';
import { desc, eq, gte, lte, and, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  complaints,
  payments,
  technicians,
  technicianWallets,
  technicianPenalties,
  serviceTypes,
  customers,
  walletTransactions,
} from '../../db/schema.ts';
import { requireAuth, requireAdminAccess, type AuthRequest } from '../../middleware/auth.ts';
import { ACTIVE_JOB_STATUSES } from '../../lib/business.ts';

const router = Router();

function getDateBounds(range: string, startStr?: string, endStr?: string): { start: Date; end: Date } {
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  switch (range) {
    case 'today':
      return { start: startOfDay(now), end: endOfDay(now) };
    case 'yesterday': {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      return { start: startOfDay(y), end: endOfDay(y) };
    }
    case 'this_week': {
      const w = new Date(now);
      w.setDate(w.getDate() - 6);
      return { start: startOfDay(w), end: endOfDay(now) };
    }
    case 'this_month': {
      const m = new Date(now.getFullYear(), now.getMonth(), 1);
      return { start: startOfDay(m), end: endOfDay(now) };
    }
    case 'last_month': {
      const lmStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lmEnd = new Date(now.getFullYear(), now.getMonth(), 0);
      return { start: startOfDay(lmStart), end: endOfDay(lmEnd) };
    }
    case 'custom': {
      const s = startStr ? new Date(startStr) : new Date(now.getTime() - 30 * 86400000);
      const e = endStr ? new Date(endStr) : now;
      return { start: startOfDay(s), end: endOfDay(e) };
    }
    default: {
      // All time / last 30 days default for rich view
      const d30 = new Date(now);
      d30.setDate(d30.getDate() - 30);
      return { start: startOfDay(d30), end: endOfDay(now) };
    }
  }
}

router.get('/', requireAuth, requireAdminAccess, async (req: AuthRequest, res) => {
  try {
    const range = typeof req.query.range === 'string' ? req.query.range : 'this_month';
    const startParam = typeof req.query.start === 'string' ? req.query.start : undefined;
    const endParam = typeof req.query.end === 'string' ? req.query.end : undefined;
    const { start, end } = getDateBounds(range, startParam, endParam);

    const [allComplaints, allPayments, allTechs, allWallets, allPenalties, allServices] = await Promise.all([
      db.select().from(complaints).where(and(gte(complaints.createdAt, start), lte(complaints.createdAt, end))),
      db.select().from(payments).where(and(gte(payments.createdAt, start), lte(payments.createdAt, end))),
      db.select().from(technicians),
      db.select().from(technicianWallets),
      db.select().from(technicianPenalties).where(and(gte(technicianPenalties.createdAt, start), lte(technicianPenalties.createdAt, end))),
      db.select().from(serviceTypes),
    ]);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayComplaintsCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(complaints)
      .where(gte(complaints.createdAt, todayStart));

    const totalComplaints = allComplaints.length;
    const pendingComplaints = allComplaints.filter((c) => ['NEW', 'PENDING_ASSIGNMENT'].includes(c.status)).length;
    const activeComplaints = allComplaints.filter((c) => ACTIVE_JOB_STATUSES.includes(c.status)).length;
    const completedComplaints = allComplaints.filter((c) => ['COMPLETED', 'WORK_COMPLETED'].includes(c.status)).length;
    const cancelledComplaints = allComplaints.filter((c) => ['CANCELLED', 'REJECTED'].includes(c.status)).length;

    const validPayments = allPayments.filter((p) => ['SUCCESS', 'VERIFIED'].includes(p.status));
    const onlinePayments = validPayments
      .filter((p) => ['ONLINE', 'UPI', 'CARD', 'BANK_TRANSFER'].includes(p.paymentMode))
      .reduce((acc, p) => acc + Number(p.amount), 0);
    const cashPayments = validPayments
      .filter((p) => p.paymentMode === 'CASH')
      .reduce((acc, p) => acc + Number(p.amount), 0);
    const totalCollection = onlinePayments + cashPayments;

    const pendingPayments = allComplaints
      .filter((c) => c.paymentStatus === 'PENDING' && !['CANCELLED', 'REJECTED'].includes(c.status))
      .reduce((acc, c) => acc + Number(c.totalAmount), 0);

    const totalWalletBalance = allWallets.reduce((acc, w) => acc + Number(w.currentBalance), 0);
    const totalCashInHand = allWallets.reduce((acc, w) => acc + Number(w.cashInHand), 0);
    const availableTechnicians = allTechs.filter((t) => t.isActive && t.isVerified && t.status === 'AVAILABLE').length;
    const assignedTechnicians = new Set(
      allComplaints.filter((c) => ACTIVE_JOB_STATUSES.includes(c.status) && c.assignedTechnicianId).map((c) => c.assignedTechnicianId)
    ).size;
    const technicianPenaltiesTotal = allPenalties
      .filter((p) => p.status === 'APPROVED')
      .reduce((acc, p) => acc + Number(p.amount), 0);

    // Chart: Daily Complaints & Revenue trend
    const dailyMap = new Map<string, { date: string; complaints: number; revenue: number; online: number; cash: number }>();
    for (const c of allComplaints) {
      const key = c.createdAt.toISOString().slice(0, 10);
      const entry = dailyMap.get(key) ?? { date: key, complaints: 0, revenue: 0, online: 0, cash: 0 };
      entry.complaints += 1;
      if (!['CANCELLED', 'REJECTED'].includes(c.status)) {
        entry.revenue += Number(c.totalAmount);
      }
      dailyMap.set(key, entry);
    }
    for (const p of validPayments) {
      const key = p.createdAt.toISOString().slice(0, 10);
      const entry = dailyMap.get(key) ?? { date: key, complaints: 0, revenue: 0, online: 0, cash: 0 };
      if (p.paymentMode === 'CASH') entry.cash += Number(p.amount);
      else entry.online += Number(p.amount);
      dailyMap.set(key, entry);
    }
    const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    // Chart: Complaint Status Distribution
    const statusMap = new Map<string, number>();
    for (const c of allComplaints) {
      statusMap.set(c.status, (statusMap.get(c.status) ?? 0) + 1);
    }
    const statusDistribution = Array.from(statusMap.entries()).map(([status, count]) => ({
      name: status.replace(/_/g, ' '),
      status,
      value: count,
    }));

    // Chart: Service-wise Revenue
    const svcMap = new Map<number, string>();
    for (const s of allServices) svcMap.set(s.id, s.name);
    const serviceRevMap = new Map<string, { name: string; revenue: number; count: number; platform: number; technician: number }>();
    for (const c of allComplaints) {
      if (['CANCELLED', 'REJECTED'].includes(c.status)) continue;
      const name = svcMap.get(c.serviceTypeId) ?? 'Other';
      const entry = serviceRevMap.get(name) ?? { name, revenue: 0, count: 0, platform: 0, technician: 0 };
      entry.revenue += Number(c.totalAmount);
      entry.platform += Number(c.platformAmount);
      entry.technician += Number(c.technicianAmount);
      entry.count += 1;
      serviceRevMap.set(name, entry);
    }
    const serviceRevenue = Array.from(serviceRevMap.values());

    // Chart: Technician Performance & Earnings
    const techPerformance = allTechs.map((t) => {
      const wallet = allWallets.find((w) => w.technicianId === t.id);
      const tComplaints = allComplaints.filter((c) => c.assignedTechnicianId === t.id);
      const completed = tComplaints.filter((c) => ['COMPLETED', 'WORK_COMPLETED'].includes(c.status)).length;
      const earnings = Number(wallet?.totalCommission ?? 0);
      return {
        id: t.id,
        name: t.fullName,
        employeeCode: t.employeeCode,
        status: t.status,
        completed,
        totalAssigned: tComplaints.length,
        earnings,
        walletBalance: Number(wallet?.currentBalance ?? 0),
        rating: Number(t.avgRating),
      };
    });

    // Chart: Monthly Complaints & Revenue (last 12 months from real DB)
    const yearAgo = new Date();
    yearAgo.setMonth(yearAgo.getMonth() - 11, 1);
    yearAgo.setHours(0, 0, 0, 0);
    const yearComplaints = await db.select().from(complaints).where(gte(complaints.createdAt, yearAgo));
    const monthlyMap = new Map<string, { month: string; complaints: number; completed: number; revenue: number }>();
    for (const c of yearComplaints) {
      const key = c.createdAt.toISOString().slice(0, 7);
      const entry = monthlyMap.get(key) ?? { month: key, complaints: 0, completed: 0, revenue: 0 };
      entry.complaints += 1;
      if (['COMPLETED', 'WORK_COMPLETED'].includes(c.status)) entry.completed += 1;
      if (!['CANCELLED', 'REJECTED'].includes(c.status)) entry.revenue += Number(c.totalAmount);
      monthlyMap.set(key, entry);
    }
    const monthlySeries = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));

    res.json({
      range,
      dateBounds: { start: start.toISOString(), end: end.toISOString() },
      kpis: {
        totalComplaints,
        pendingComplaints,
        activeComplaints,
        completedComplaints,
        cancelledComplaints,
        todaysComplaints: todayComplaintsCount[0]?.count ?? 0,
        onlinePayments,
        cashPayments,
        totalCollection,
        pendingPayments,
        totalWalletBalance,
        totalCashInHand,
        availableTechnicians,
        assignedTechnicians,
        technicianPenaltiesTotal,
      },
      charts: {
        dailySeries,
        monthlySeries,
        statusDistribution,
        serviceRevenue,
        techPerformance,
        paymentSplit: [
          { name: 'Online Payments', value: onlinePayments },
          { name: 'Cash Payments', value: cashPayments },
        ],
      },
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard metrics.' });
  }
});

// CSV Report Export
router.get('/export/:reportType', requireAuth, requireAdminAccess, async (req: AuthRequest, res) => {
  try {
    const reportType = req.params.reportType;
    const esc = (v: unknown) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };

    if (reportType === 'complaints') {
      const rows = await db
        .select({
          complaintNumber: complaints.complaintNumber,
          customerName: customers.fullName,
          mobile: complaints.mobileSnapshot,
          service: serviceTypes.name,
          status: complaints.status,
          paymentStatus: complaints.paymentStatus,
          totalAmount: complaints.totalAmount,
          technicianAmount: complaints.technicianAmount,
          platformAmount: complaints.platformAmount,
          preferredDate: complaints.preferredDate,
          createdAt: complaints.createdAt,
        })
        .from(complaints)
        .leftJoin(customers, eq(complaints.customerId, customers.id))
        .leftJoin(serviceTypes, eq(complaints.serviceTypeId, serviceTypes.id))
        .orderBy(desc(complaints.createdAt));

      const header = 'Complaint No,Customer,Mobile,Service,Status,Payment Status,Total Amount,Technician Share,Platform Share,Preferred Date,Created At\n';
      const body = rows
        .map((r) =>
          [
            r.complaintNumber,
            r.customerName,
            r.mobile,
            r.service,
            r.status,
            r.paymentStatus,
            r.totalAmount,
            r.technicianAmount,
            r.platformAmount,
            r.preferredDate,
            r.createdAt.toISOString(),
          ]
            .map(esc)
            .join(',')
        )
        .join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="aerocool-complaints-report.csv"');
      res.send(header + body);
      return;
    }

    if (reportType === 'payments') {
      const rows = await db
        .select({
          paymentNumber: payments.paymentNumber,
          complaintNumber: complaints.complaintNumber,
          customerName: customers.fullName,
          amount: payments.amount,
          mode: payments.paymentMode,
          status: payments.status,
          ref: payments.transactionRef,
          createdAt: payments.createdAt,
        })
        .from(payments)
        .leftJoin(complaints, eq(payments.complaintId, complaints.id))
        .leftJoin(customers, eq(payments.customerId, customers.id))
        .orderBy(desc(payments.createdAt));

      const header = 'Payment No,Complaint No,Customer,Amount,Mode,Status,Reference,Date\n';
      const body = rows
        .map((r) =>
          [r.paymentNumber, r.complaintNumber, r.customerName, r.amount, r.mode, r.status, r.ref, r.createdAt.toISOString()]
            .map(esc)
            .join(',')
        )
        .join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="aerocool-payments-report.csv"');
      res.send(header + body);
      return;
    }

    if (reportType === 'wallet-ledger') {
      const rows = await db
        .select({
          txNo: walletTransactions.transactionNumber,
          techName: technicians.fullName,
          type: walletTransactions.transactionType,
          credit: walletTransactions.creditAmount,
          debit: walletTransactions.debitAmount,
          prevBal: walletTransactions.previousBalance,
          newBal: walletTransactions.newBalance,
          ref: walletTransactions.referenceNumber,
          remarks: walletTransactions.remarks,
          createdAt: walletTransactions.createdAt,
        })
        .from(walletTransactions)
        .leftJoin(technicians, eq(walletTransactions.technicianId, technicians.id))
        .orderBy(desc(walletTransactions.createdAt));

      const header = 'Tx No,Technician,Type,Credit,Debit,Prev Balance,New Balance,Reference,Remarks,Date\n';
      const body = rows
        .map((r) =>
          [r.txNo, r.techName, r.type, r.credit, r.debit, r.prevBal, r.newBal, r.ref, r.remarks, r.createdAt.toISOString()]
            .map(esc)
            .join(',')
        )
        .join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="aerocool-wallet-ledger.csv"');
      res.send(header + body);
      return;
    }

    res.status(400).json({ error: 'Unknown report type.' });
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).json({ error: 'Failed to export report.' });
  }
});

export default router;
