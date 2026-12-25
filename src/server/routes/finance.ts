import crypto from 'crypto';
import { Router } from 'express';
import { eq, desc, and, asc, or, ilike, gte, sql, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  payments,
  paymentWebhooks,
  refunds,
  complaints,
  complaintStatusHistory,
  customers,
  technicians,
  technicianWallets,
  walletTransactions,
  technicianPenalties,
  penaltyRules,
  cashSettlements,
  customerFeedback,
  notifications,
  auditLogs,
  applicationSettings,
} from '../../db/schema.ts';
import { requireAuth, requirePermission, hasPermission, type AuthRequest } from '../../middleware/auth.ts';
import { postWalletTransaction, generateSequenceCode, createNotification, logAudit } from '../../lib/business.ts';

const router = Router();

// --- Payments ---
router.get('/payments', requireAuth, async (req: AuthRequest, res) => {
  const isAdmin = hasPermission(req.appUser!, 'PAYMENTS', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'ALL';
  const modeFilter = typeof req.query.mode === 'string' ? req.query.mode : 'ALL';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const conds = [];
  if (!isAdmin && req.appUser!.customerId) {
    conds.push(eq(payments.customerId, req.appUser!.customerId));
  }
  if (statusFilter && statusFilter !== 'ALL') conds.push(eq(payments.status, statusFilter));
  if (modeFilter === 'ONLINE_GROUP') {
    conds.push(sql`${payments.paymentMode} IN ('ONLINE', 'UPI', 'CARD', 'BANK_TRANSFER')`);
  } else if (modeFilter && modeFilter !== 'ALL') {
    conds.push(eq(payments.paymentMode, modeFilter));
  }
  if (search) {
    conds.push(
      or(
        ilike(payments.paymentNumber, `%${search}%`),
        ilike(payments.transactionRef, `%${search}%`),
        ilike(complaints.complaintNumber, `%${search}%`),
        ilike(customers.fullName, `%${search}%`)
      )
    );
  }
  const whereClause = conds.length > 0 ? and(...conds) : undefined;

  const [rows, totalRes] = await Promise.all([
    db
      .select({
        id: payments.id,
        paymentNumber: payments.paymentNumber,
        complaintId: payments.complaintId,
        complaintNumber: complaints.complaintNumber,
        customerId: payments.customerId,
        customerName: customers.fullName,
        technicianId: payments.technicianId,
        technicianName: technicians.fullName,
        amount: payments.amount,
        paymentMode: payments.paymentMode,
        gatewayOrderId: payments.gatewayOrderId,
        transactionRef: payments.transactionRef,
        status: payments.status,
        remarks: payments.remarks,
        paidAt: payments.paidAt,
        verifiedAt: payments.verifiedAt,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .leftJoin(complaints, eq(payments.complaintId, complaints.id))
      .leftJoin(customers, eq(payments.customerId, customers.id))
      .leftJoin(technicians, eq(payments.technicianId, technicians.id))
      .where(whereClause)
      .orderBy(desc(payments.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(payments)
      .leftJoin(complaints, eq(payments.complaintId, complaints.id))
      .leftJoin(customers, eq(payments.customerId, customers.id))
      .where(whereClause),
  ]);

  res.json({ payments: rows, total: totalRes[0]?.count ?? 0, page, limit });
});

// Record payment (Cash collection or Razorpay sandbox server-recorded order)
router.post('/payments/record', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    complaintId: z.number().int(),
    paymentMode: z.enum(['ONLINE', 'CASH', 'UPI', 'CARD', 'BANK_TRANSFER']),
    amount: z.number().positive(),
    transactionRef: z.string().max(120).optional(),
    idempotencyKey: z.string().max(100).optional(),
    remarks: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment details.' });
    return;
  }

  const d = parsed.data;
  const [cmp] = await db.select().from(complaints).where(eq(complaints.id, d.complaintId)).limit(1);
  if (!cmp) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }

  const isAdmin = hasPermission(req.appUser!, 'PAYMENTS', 'ADD') || req.appUser!.roleCode === 'SUPER_ADMIN';
  const isOwner = req.appUser!.customerId !== null && cmp.customerId === req.appUser!.customerId;
  const isAssignedTech = req.appUser!.technicianId !== null && cmp.assignedTechnicianId === req.appUser!.technicianId;
  if (!isAdmin && !isOwner && !isAssignedTech) {
    res.status(403).json({ error: 'Forbidden: Not authorized to record payment for this complaint.' });
    return;
  }

  if (['CANCELLED', 'REJECTED'].includes(cmp.status)) {
    res.status(400).json({ error: 'Cannot record payment for a cancelled or rejected complaint.' });
    return;
  }
  if (['PAID', 'VERIFIED'].includes(cmp.paymentStatus)) {
    res.status(409).json({ error: 'Payment has already been completed for this complaint.' });
    return;
  }

  const isCash = d.paymentMode === 'CASH';
  // Prevent customers from self-confirming cash payments (only admin or assigned technician may confirm cash received)
  if (isCash && !isAdmin && !isAssignedTech) {
    res.status(403).json({ error: 'Only the assigned technician or admin can record cash collections.' });
    return;
  }

  // Enforce exact complaint total match for non-admin callers
  if (!isAdmin && Math.abs(d.amount - Number(cmp.totalAmount)) > 0.01) {
    res.status(400).json({ error: `Payment amount must match the complaint total (₹${Number(cmp.totalAmount).toFixed(2)}).` });
    return;
  }

  if (d.idempotencyKey) {
    const dup = await db.select().from(payments).where(eq(payments.idempotencyKey, d.idempotencyKey)).limit(1);
    if (dup[0]) {
      res.json({ payment: dup[0], duplicate: true });
      return;
    }
  }

  const payNum = await generateSequenceCode('PAY', 5);
  // Note: Online payments enter PENDING until server/admin verification or webhook confirmation!
  const initialStatus = isCash ? 'SUCCESS' : 'PENDING';
  const orderId = !isCash ? `order_${crypto.randomBytes(6).toString('hex')}` : '';
  const canCompleteNow = ['WORK_COMPLETED', 'PAYMENT_PENDING'].includes(cmp.status);

  const [paymentRow] = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(payments)
      .values({
        paymentNumber: payNum,
        complaintId: cmp.id,
        customerId: cmp.customerId,
        technicianId: cmp.assignedTechnicianId,
        amount: d.amount.toFixed(2),
        paymentMode: d.paymentMode,
        gatewayOrderId: orderId,
        transactionRef: d.transactionRef || (isCash ? payNum : orderId),
        idempotencyKey: d.idempotencyKey ?? null,
        status: initialStatus,
        remarks: d.remarks ?? (isCash ? 'Cash collected on site' : 'Awaiting server/admin payment verification'),
        paidAt: isCash ? new Date() : null,
      })
      .returning();

    if (isCash) {
      await tx
        .update(complaints)
        .set({
          paymentStatus: 'PAID',
          status: canCompleteNow ? 'COMPLETED' : cmp.status,
          completedAt: canCompleteNow ? new Date() : cmp.completedAt,
          updatedAt: new Date(),
        })
        .where(eq(complaints.id, cmp.id));

      // Record cash collection in technician's cash-in-hand ledger
      if (cmp.assignedTechnicianId) {
        await postWalletTransaction(tx, {
          technicianId: cmp.assignedTechnicianId,
          complaintId: cmp.id,
          transactionType: 'CASH_COLLECTION',
          creditAmount: 0,
          debitAmount: 0,
          cashInHandDelta: d.amount,
          referenceNumber: payNum,
          idempotencyKey: `CASH-COL-${payNum}`,
          remarks: `Cash collected ₹${d.amount.toFixed(2)} for ${cmp.complaintNumber} (pending settlement)`,
          createdByUserId: req.appUser!.id,
          createdByName: req.appUser!.fullName,
        });

        // Credit technician commission once if not settled
        if (!cmp.commissionSettled) {
          await postWalletTransaction(tx, {
            technicianId: cmp.assignedTechnicianId,
            complaintId: cmp.id,
            transactionType: 'COMMISSION',
            creditAmount: Number(cmp.technicianAmount),
            debitAmount: 0,
            referenceNumber: cmp.complaintNumber,
            idempotencyKey: `COMM-${cmp.complaintNumber}`,
            remarks: `Service commission credited for ${cmp.complaintNumber}`,
            createdByUserId: req.appUser!.id,
            createdByName: 'System',
          });
          await tx
            .update(complaints)
            .set({ commissionSettled: true })
            .where(eq(complaints.id, cmp.id));
        }
      }
    } else {
      await tx
        .update(complaints)
        .set({ paymentStatus: 'PENDING', updatedAt: new Date() })
        .where(eq(complaints.id, cmp.id));
    }

    return inserted;
  });

  await createNotification({
    recipientRole: 'ADMIN',
    eventType: 'PAYMENT_RECEIVED',
    title: isCash ? `Cash Collected — ${cmp.complaintNumber}` : `Online Payment Pending Verification`,
    message: `₹${d.amount.toFixed(2)} via ${d.paymentMode} (${payNum}).`,
    complaintId: cmp.id,
  });

  await logAudit({
    userId: req.appUser!.id,
    username: req.appUser!.fullName,
    action: 'RECORD_PAYMENT',
    module: 'PAYMENTS',
    recordId: payNum,
    newValue: { amount: d.amount, mode: d.paymentMode, status: initialStatus },
  });

  res.status(201).json({ payment: paymentRow });
});

// Admin verifies / rejects online or cash payment
router.post('/payments/:id/verify', requireAuth, requirePermission('PAYMENTS', 'APPROVE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid payment ID.' });
    return;
  }
  const schema = z.object({
    decision: z.enum(['VERIFIED', 'REJECTED']),
    remarks: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Decision must be VERIFIED or REJECTED.' });
    return;
  }
  const { decision, remarks } = parsed.data;

  const [pay] = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
  if (!pay) {
    res.status(404).json({ error: 'Payment record not found.' });
    return;
  }
  if (pay.status !== 'PENDING') {
    res.status(409).json({ error: `Payment is already ${pay.status} and cannot be modified.` });
    return;
  }

  const [cmp] = await db.select().from(complaints).where(eq(complaints.id, pay.complaintId)).limit(1);

  await db.transaction(async (tx) => {
    await tx
      .update(payments)
      .set({
        status: decision,
        verifiedByUserId: req.appUser!.id,
        verifiedAt: new Date(),
        paidAt: decision === 'VERIFIED' ? (pay.paidAt ?? new Date()) : pay.paidAt,
        remarks: remarks ?? pay.remarks,
      })
      .where(eq(payments.id, id));

    if (cmp && decision === 'VERIFIED') {
      const canComplete = ['WORK_COMPLETED', 'PAYMENT_PENDING'].includes(cmp.status);
      await tx
        .update(complaints)
        .set({
          paymentStatus: 'VERIFIED',
          status: canComplete ? 'COMPLETED' : cmp.status,
          completedAt: canComplete ? (cmp.completedAt ?? new Date()) : cmp.completedAt,
          updatedAt: new Date(),
        })
        .where(eq(complaints.id, cmp.id));

      await tx.insert(complaintStatusHistory).values({
        complaintId: cmp.id,
        fromStatus: cmp.status,
        toStatus: canComplete ? 'COMPLETED' : cmp.status,
        changedByUserId: req.appUser!.id,
        changedByName: req.appUser!.fullName,
        notes: `Payment ${pay.paymentNumber} verified (₹${pay.amount}).`,
      });

      // Credit commission atomically once (idempotent!)
      if (cmp.assignedTechnicianId && !cmp.commissionSettled) {
        await postWalletTransaction(tx, {
          technicianId: cmp.assignedTechnicianId,
          complaintId: cmp.id,
          transactionType: 'COMMISSION',
          creditAmount: Number(cmp.technicianAmount),
          debitAmount: 0,
          onlineCollectedDelta: pay.paymentMode !== 'CASH' ? Number(pay.amount) : 0,
          referenceNumber: pay.paymentNumber,
          idempotencyKey: `COMM-${cmp.complaintNumber}`,
          remarks: `Commission credited upon payment verification for ${cmp.complaintNumber}`,
          createdByUserId: req.appUser!.id,
          createdByName: req.appUser!.fullName,
        });
        await tx.update(complaints).set({ commissionSettled: true }).where(eq(complaints.id, cmp.id));
      }
    } else if (cmp && decision === 'REJECTED') {
      await tx
        .update(complaints)
        .set({ paymentStatus: 'PENDING', updatedAt: new Date() })
        .where(and(eq(complaints.id, cmp.id), eq(complaints.paymentStatus, 'PENDING')));
    }
  });

  if (cmp && decision === 'VERIFIED') {
    await createNotification({
      recipientRole: 'CUSTOMER',
      recipientCustomerId: cmp.customerId,
      eventType: 'PAYMENT_CONFIRMATION',
      title: `Payment Verified — ${cmp.complaintNumber}`,
      message: `Your payment of ₹${pay.amount} (${pay.paymentNumber}) has been verified.`,
      complaintId: cmp.id,
    });
  } else if (cmp && decision === 'REJECTED') {
    await createNotification({
      recipientRole: 'CUSTOMER',
      recipientCustomerId: cmp.customerId,
      eventType: 'PAYMENT_CONFIRMATION',
      title: `Payment Verification Rejected — ${cmp.complaintNumber}`,
      message: `Your payment reference ${pay.paymentNumber} could not be verified. ${remarks || 'Please retry payment.'}`,
      complaintId: cmp.id,
    });
  }

  await logAudit({
    userId: req.appUser!.id,
    username: req.appUser!.fullName,
    action: `PAYMENT_${decision}`,
    module: 'PAYMENTS',
    recordId: pay.paymentNumber,
    oldValue: { status: pay.status },
    newValue: { status: decision },
  });

  res.json({ status: decision });
});

// Razorpay Webhook Verification Endpoint
router.post('/webhooks/razorpay', async (req, res) => {
  const secret = process.env['RAZORPAY_WEBHOOK_SECRET'];
  const signature = req.headers['x-razorpay-signature'];
  const eventId = (req.body?.id as string) || `evt_${Date.now()}`;
  const eventType = (req.body?.event as string) || 'unknown';

  let signatureValid = false;
  if (secret && typeof signature === 'string') {
    const expected = crypto.createHmac('sha256', secret).update(JSON.stringify(req.body)).digest('hex');
    const expectedBuf = Buffer.from(expected, 'utf8');
    const sigBuf = Buffer.from(signature, 'utf8');
    signatureValid = expectedBuf.length === sigBuf.length && crypto.timingSafeEqual(expectedBuf, sigBuf);
  }

  try {
    await db
      .insert(paymentWebhooks)
      .values({
        provider: 'RAZORPAY',
        eventId,
        eventType,
        payload: req.body ?? {},
        signatureValid,
        processed: signatureValid,
      })
      .onConflictDoNothing();

    if (!secret) {
      res.status(202).json({ received: true, verified: false, message: 'RAZORPAY_WEBHOOK_SECRET not configured.' });
      return;
    }
    if (!signatureValid) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }
    res.json({ received: true, verified: true });
  } catch (err) {
    console.error('Webhook handling error:', err);
    res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

// Refunds
router.post('/payments/:id/refund', requireAuth, requirePermission('PAYMENTS', 'PAYMENT_MANAGE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid payment ID.' });
    return;
  }
  const schema = z.object({
    amount: z.number().positive(),
    reason: z.string().min(3).max(400),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid refund amount and reason required.' });
    return;
  }
  const { amount, reason } = parsed.data;

  const [pay] = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
  if (!pay) {
    res.status(404).json({ error: 'Payment not found.' });
    return;
  }
  if (pay.status === 'REFUNDED') {
    res.status(409).json({ error: 'Payment has already been refunded.' });
    return;
  }
  if (amount > Number(pay.amount)) {
    res.status(400).json({ error: 'Refund amount cannot exceed original payment amount.' });
    return;
  }

  const refCode = await generateSequenceCode('RFD', 5);
  const [refund] = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(refunds)
      .values({
        paymentId: pay.id,
        complaintId: pay.complaintId,
        amount: amount.toFixed(2),
        reason,
        refundRef: refCode,
        createdByUserId: req.appUser!.id,
      })
      .returning();

    await tx.update(payments).set({ status: 'REFUNDED' }).where(eq(payments.id, pay.id));
    await tx.update(complaints).set({ paymentStatus: 'REFUNDED' }).where(eq(complaints.id, pay.complaintId));
    return inserted;
  });

  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'PROCESS_REFUND', module: 'PAYMENTS', recordId: refCode, newValue: { paymentId: pay.id, amount, reason } });
  res.status(201).json({ refund });
});

// --- Technician Wallets & Immutable Ledger ---
router.get('/wallets', requireAuth, async (req: AuthRequest, res) => {
  const isAdmin = hasPermission(req.appUser!, 'WALLETS', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && !req.appUser!.technicianId) {
    res.status(403).json({ error: 'Forbidden: Wallet records are restricted to technicians and administrators.' });
    return;
  }
  const rows = await db
    .select({
      walletId: technicianWallets.id,
      technicianId: technicians.id,
      employeeCode: technicians.employeeCode,
      fullName: technicians.fullName,
      mobile: technicians.mobile,
      status: technicians.status,
      openingBalance: technicianWallets.openingBalance,
      currentBalance: technicianWallets.currentBalance,
      totalCredit: technicianWallets.totalCredit,
      totalDebit: technicianWallets.totalDebit,
      totalCommission: technicianWallets.totalCommission,
      totalPenalties: technicianWallets.totalPenalties,
      cashInHand: technicianWallets.cashInHand,
      onlineCollected: technicianWallets.onlineCollected,
      updatedAt: technicianWallets.updatedAt,
    })
    .from(technicians)
    .leftJoin(technicianWallets, eq(technicians.id, technicianWallets.technicianId))
    .where(!isAdmin ? eq(technicians.id, req.appUser!.technicianId!) : undefined)
    .orderBy(asc(technicians.id));

  res.json({ wallets: rows });
});

router.get('/wallets/:techId/transactions', requireAuth, async (req: AuthRequest, res) => {
  const techId = Number(req.params.techId);
  if (!Number.isFinite(techId)) {
    res.status(400).json({ error: 'Invalid technician ID.' });
    return;
  }
  const isAdmin = hasPermission(req.appUser!, 'WALLETS', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && req.appUser!.technicianId !== techId) {
    res.status(403).json({ error: 'Forbidden: Cannot access another technician wallet ledger.' });
    return;
  }
  const typeFilter = typeof req.query.type === 'string' ? req.query.type : 'ALL';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const conds = [eq(walletTransactions.technicianId, techId)];
  if (typeFilter && typeFilter !== 'ALL') {
    conds.push(eq(walletTransactions.transactionType, typeFilter));
  }
  const whereClause = and(...conds);

  const [rows, totalRes] = await Promise.all([
    db
      .select()
      .from(walletTransactions)
      .where(whereClause)
      .orderBy(desc(walletTransactions.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ count: sql<number>`count(*)::int` }).from(walletTransactions).where(whereClause),
  ]);

  res.json({ transactions: rows, total: totalRes[0]?.count ?? 0, page, limit });
});

router.post('/wallets/:techId/adjust', requireAuth, requirePermission('WALLETS', 'APPROVE'), async (req: AuthRequest, res) => {
  const techId = Number(req.params.techId);
  const schema = z.object({
    type: z.enum(['CREDIT', 'DEBIT']),
    amount: z.number().positive().max(100000),
    remarks: z.string().min(3).max(300),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid adjustment type, positive amount, and remarks required.' });
    return;
  }

  const entry = await db.transaction(async (tx) =>
    postWalletTransaction(tx, {
      technicianId: techId,
      transactionType: 'MANUAL_ADJUSTMENT',
      creditAmount: parsed.data.type === 'CREDIT' ? parsed.data.amount : 0,
      debitAmount: parsed.data.type === 'DEBIT' ? parsed.data.amount : 0,
      remarks: parsed.data.remarks,
      createdByUserId: req.appUser!.id,
      createdByName: req.appUser!.fullName,
    })
  );

  await createNotification({
    recipientRole: 'TECHNICIAN',
    recipientTechnicianId: techId,
    eventType: 'WALLET_ADJUSTMENT',
    title: `Wallet ${parsed.data.type}: ₹${parsed.data.amount}`,
    message: parsed.data.remarks,
  });

  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'WALLET_ADJUSTMENT', module: 'WALLETS', recordId: entry.transactionNumber, newValue: parsed.data });
  res.status(201).json({ transaction: entry });
});

// --- Penalties ---
router.get('/penalties', requireAuth, async (req: AuthRequest, res) => {
  const isAdmin = hasPermission(req.appUser!, 'PENALTIES', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
  const techIdFilter = req.query.technicianId ? Number(req.query.technicianId) : null;
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'ALL';
  const typeFilter = typeof req.query.type === 'string' ? req.query.type : 'ALL';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const conds = [];
  if (!isAdmin) {
    if (!req.appUser!.technicianId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    conds.push(eq(technicianPenalties.technicianId, req.appUser!.technicianId));
  } else if (techIdFilter && Number.isFinite(techIdFilter)) {
    conds.push(eq(technicianPenalties.technicianId, techIdFilter));
  }
  if (statusFilter && statusFilter !== 'ALL') conds.push(eq(technicianPenalties.status, statusFilter));
  if (typeFilter && typeFilter !== 'ALL') conds.push(eq(technicianPenalties.penaltyType, typeFilter));
  if (search) {
    conds.push(
      or(
        ilike(technicianPenalties.penaltyNumber, `%${search}%`),
        ilike(technicianPenalties.reason, `%${search}%`),
        ilike(technicians.fullName, `%${search}%`)
      )
    );
  }
  const whereClause = conds.length > 0 ? and(...conds) : undefined;

  const [rows, totalRes] = await Promise.all([
    db
      .select({
        id: technicianPenalties.id,
        penaltyNumber: technicianPenalties.penaltyNumber,
        technicianId: technicianPenalties.technicianId,
        technicianName: technicians.fullName,
        complaintId: technicianPenalties.complaintId,
        complaintNumber: complaints.complaintNumber,
        penaltyType: technicianPenalties.penaltyType,
        amount: technicianPenalties.amount,
        reason: technicianPenalties.reason,
        status: technicianPenalties.status,
        reversalReason: technicianPenalties.reversalReason,
        approvedAt: technicianPenalties.approvedAt,
        createdAt: technicianPenalties.createdAt,
      })
      .from(technicianPenalties)
      .leftJoin(technicians, eq(technicianPenalties.technicianId, technicians.id))
      .leftJoin(complaints, eq(technicianPenalties.complaintId, complaints.id))
      .where(whereClause)
      .orderBy(desc(technicianPenalties.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(technicianPenalties)
      .leftJoin(technicians, eq(technicianPenalties.technicianId, technicians.id))
      .where(whereClause),
  ]);

  res.json({ penalties: rows, total: totalRes[0]?.count ?? 0, page, limit });
});

router.post('/penalties', requireAuth, requirePermission('PENALTIES', 'ADD'), async (req: AuthRequest, res) => {
  const schema = z.object({
    technicianId: z.number().int(),
    complaintId: z.number().int().nullable().optional(),
    penaltyRuleId: z.number().int().nullable().optional(),
    penaltyType: z.string().min(2).max(50),
    amount: z.number().positive(),
    reason: z.string().min(3).max(400),
    autoApprove: z.boolean().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid penalty details required.' });
    return;
  }

  const pNum = await generateSequenceCode('PEN', 5);
  const d = parsed.data;

  const [penalty] = await db
    .insert(technicianPenalties)
    .values({
      penaltyNumber: pNum,
      technicianId: d.technicianId,
      complaintId: d.complaintId ?? null,
      penaltyRuleId: d.penaltyRuleId ?? null,
      penaltyType: d.penaltyType,
      amount: d.amount.toFixed(2),
      reason: d.reason,
      status: 'PENDING',
    })
    .returning();

  if (d.autoApprove && hasPermission(req.appUser!, 'PENALTIES', 'APPROVE')) {
    await db.transaction(async (tx) => {
      const ledger = await postWalletTransaction(tx, {
        technicianId: d.technicianId,
        complaintId: d.complaintId ?? null,
        transactionType: 'PENALTY',
        debitAmount: d.amount,
        referenceNumber: pNum,
        idempotencyKey: `PEN-DEBIT-${pNum}`,
        remarks: `Penalty ${d.penaltyType}: ${d.reason}`,
        createdByUserId: req.appUser!.id,
        createdByName: req.appUser!.fullName,
      });
      await tx
        .update(technicianPenalties)
        .set({ status: 'APPROVED', approvedByUserId: req.appUser!.id, approvedAt: new Date(), walletTransactionId: ledger.id })
        .where(eq(technicianPenalties.id, penalty.id));
    });
  }

  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'CREATE_PENALTY', module: 'PENALTIES', recordId: pNum, newValue: d });
  res.status(201).json({ penalty });
});

router.post('/penalties/:id/approve', requireAuth, requirePermission('PENALTIES', 'APPROVE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const [pen] = await db.select().from(technicianPenalties).where(eq(technicianPenalties.id, id)).limit(1);
  if (!pen || pen.status !== 'PENDING') {
    res.status(400).json({ error: 'Penalty is not pending approval.' });
    return;
  }

  await db.transaction(async (tx) => {
    const ledger = await postWalletTransaction(tx, {
      technicianId: pen.technicianId,
      complaintId: pen.complaintId,
      transactionType: 'PENALTY',
      debitAmount: Number(pen.amount),
      referenceNumber: pen.penaltyNumber,
      idempotencyKey: `PEN-DEBIT-${pen.penaltyNumber}`,
      remarks: `Approved penalty (${pen.penaltyType}): ${pen.reason}`,
      createdByUserId: req.appUser!.id,
      createdByName: req.appUser!.fullName,
    });
    await tx
      .update(technicianPenalties)
      .set({ status: 'APPROVED', approvedByUserId: req.appUser!.id, approvedAt: new Date(), walletTransactionId: ledger.id })
      .where(eq(technicianPenalties.id, id));
  });

  await createNotification({
    recipientRole: 'TECHNICIAN',
    recipientTechnicianId: pen.technicianId,
    eventType: 'PENALTY_NOTIFICATION',
    title: `Penalty Applied: ₹${pen.amount}`,
    message: `${pen.penaltyType}: ${pen.reason}`,
  });

  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'APPROVE_PENALTY', module: 'PENALTIES', recordId: pen.penaltyNumber, newValue: { status: 'APPROVED' } });
  res.json({ status: 'APPROVED' });
});

router.post('/penalties/:id/reverse', requireAuth, requirePermission('PENALTIES', 'APPROVE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const { reason } = req.body as { reason?: string };
  const [pen] = await db.select().from(technicianPenalties).where(eq(technicianPenalties.id, id)).limit(1);
  if (!pen || pen.status !== 'APPROVED') {
    res.status(400).json({ error: 'Only approved penalties can be reversed.' });
    return;
  }

  await db.transaction(async (tx) => {
    await postWalletTransaction(tx, {
      technicianId: pen.technicianId,
      complaintId: pen.complaintId,
      transactionType: 'REFUND',
      creditAmount: Number(pen.amount),
      referenceNumber: `REV-${pen.penaltyNumber}`,
      idempotencyKey: `PEN-REV-${pen.penaltyNumber}`,
      remarks: `Penalty reversal (${pen.penaltyNumber}): ${reason || 'Admin waiver'}`,
      createdByUserId: req.appUser!.id,
      createdByName: req.appUser!.fullName,
    });
    await tx
      .update(technicianPenalties)
      .set({ status: 'REVERSED', reversalReason: reason || 'Admin waiver' })
      .where(eq(technicianPenalties.id, id));
  });

  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'REVERSE_PENALTY', module: 'PENALTIES', recordId: pen.penaltyNumber, newValue: { status: 'REVERSED', reason } });
  res.json({ status: 'REVERSED' });
});

// --- Cash Settlements ---
router.get('/settlements', requireAuth, async (req: AuthRequest, res) => {
  const isAdmin = hasPermission(req.appUser!, 'SETTLEMENTS', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
  const techIdFilter = req.query.technicianId ? Number(req.query.technicianId) : null;
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'ALL';
  const modeFilter = typeof req.query.mode === 'string' ? req.query.mode : 'ALL';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const conds = [];
  if (!isAdmin) {
    if (!req.appUser!.technicianId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    conds.push(eq(cashSettlements.technicianId, req.appUser!.technicianId));
  } else if (techIdFilter && Number.isFinite(techIdFilter)) {
    conds.push(eq(cashSettlements.technicianId, techIdFilter));
  }
  if (statusFilter && statusFilter !== 'ALL') conds.push(eq(cashSettlements.status, statusFilter));
  if (modeFilter && modeFilter !== 'ALL') conds.push(eq(cashSettlements.paymentMode, modeFilter));
  if (search) {
    conds.push(
      or(
        ilike(cashSettlements.settlementNumber, `%${search}%`),
        ilike(cashSettlements.referenceNumber, `%${search}%`),
        ilike(technicians.fullName, `%${search}%`)
      )
    );
  }
  const whereClause = conds.length > 0 ? and(...conds) : undefined;

  const [rows, totalRes] = await Promise.all([
    db
      .select({
        id: cashSettlements.id,
        settlementNumber: cashSettlements.settlementNumber,
        technicianId: cashSettlements.technicianId,
        technicianName: technicians.fullName,
        amount: cashSettlements.amount,
        paymentMode: cashSettlements.paymentMode,
        referenceNumber: cashSettlements.referenceNumber,
        status: cashSettlements.status,
        remarks: cashSettlements.remarks,
        approvedAt: cashSettlements.approvedAt,
        createdAt: cashSettlements.createdAt,
      })
      .from(cashSettlements)
      .leftJoin(technicians, eq(cashSettlements.technicianId, technicians.id))
      .where(whereClause)
      .orderBy(desc(cashSettlements.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(cashSettlements)
      .leftJoin(technicians, eq(cashSettlements.technicianId, technicians.id))
      .where(whereClause),
  ]);

  res.json({ settlements: rows, total: totalRes[0]?.count ?? 0, page, limit });
});

router.post('/settlements', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    technicianId: z.number().int(),
    amount: z.number().positive(),
    paymentMode: z.enum(['UPI', 'BANK_TRANSFER', 'CASH_DEPOSIT']).default('UPI'),
    referenceNumber: z.string().min(2).max(100),
    remarks: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid settlement amount and reference required.' });
    return;
  }

  const isAdmin = hasPermission(req.appUser!, 'SETTLEMENTS', 'ADD') || req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && req.appUser!.technicianId !== parsed.data.technicianId) {
    res.status(403).json({ error: 'Forbidden: Cannot submit settlement for another technician.' });
    return;
  }

  // Validate against unsettled cash in hand so technicians cannot over-settle
  const [walletRow] = await db
    .select()
    .from(technicianWallets)
    .where(eq(technicianWallets.technicianId, parsed.data.technicianId))
    .limit(1);
  if (!isAdmin) {
    const cashInHand = Number(walletRow?.cashInHand ?? 0);
    if (parsed.data.amount > cashInHand + 0.01) {
      res.status(400).json({ error: `Settlement amount cannot exceed unsettled cash in hand (₹${cashInHand.toFixed(2)}).` });
      return;
    }
  }

  const sNum = await generateSequenceCode('STL', 5);
  const [row] = await db
    .insert(cashSettlements)
    .values({
      settlementNumber: sNum,
      technicianId: parsed.data.technicianId,
      amount: parsed.data.amount.toFixed(2),
      paymentMode: parsed.data.paymentMode,
      referenceNumber: parsed.data.referenceNumber,
      remarks: parsed.data.remarks ?? '',
      status: 'PENDING',
    })
    .returning();

  await createNotification({
    recipientRole: 'ADMIN',
    eventType: 'PENDING_SETTLEMENT',
    title: `Cash Settlement Request (${sNum})`,
    message: `₹${parsed.data.amount.toFixed(2)} submitted via ${parsed.data.paymentMode} (Ref: ${parsed.data.referenceNumber}).`,
  });

  res.status(201).json({ settlement: row });
});

router.post('/settlements/:id/approve', requireAuth, requirePermission('SETTLEMENTS', 'APPROVE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const [stl] = await db.select().from(cashSettlements).where(eq(cashSettlements.id, id)).limit(1);
  if (!stl || stl.status !== 'PENDING') {
    res.status(400).json({ error: 'Settlement is not pending.' });
    return;
  }

  await db.transaction(async (tx) => {
    const ledger = await postWalletTransaction(tx, {
      technicianId: stl.technicianId,
      transactionType: 'CASH_SETTLEMENT',
      creditAmount: 0,
      debitAmount: 0,
      cashInHandDelta: -Number(stl.amount),
      referenceNumber: stl.settlementNumber,
      idempotencyKey: `STL-${stl.settlementNumber}`,
      remarks: `Cash settlement approved (${stl.paymentMode}, Ref: ${stl.referenceNumber})`,
      createdByUserId: req.appUser!.id,
      createdByName: req.appUser!.fullName,
    });
    await tx
      .update(cashSettlements)
      .set({ status: 'APPROVED', approvedByUserId: req.appUser!.id, approvedAt: new Date(), walletTransactionId: ledger.id })
      .where(eq(cashSettlements.id, id));
  });

  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'APPROVE_SETTLEMENT', module: 'SETTLEMENTS', recordId: stl.settlementNumber, newValue: { status: 'APPROVED', amount: stl.amount } });
  res.json({ status: 'APPROVED' });
});

router.post('/settlements/:id/reject', requireAuth, requirePermission('SETTLEMENTS', 'APPROVE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid settlement ID.' });
    return;
  }
  const [stl] = await db.select().from(cashSettlements).where(eq(cashSettlements.id, id)).limit(1);
  if (!stl || stl.status !== 'PENDING') {
    res.status(400).json({ error: 'Settlement is not pending.' });
    return;
  }
  await db.update(cashSettlements).set({ status: 'REJECTED' }).where(eq(cashSettlements.id, id));
  await logAudit({ userId: req.appUser!.id, username: req.appUser!.fullName, action: 'REJECT_SETTLEMENT', module: 'SETTLEMENTS', recordId: stl.settlementNumber, newValue: { status: 'REJECTED' } });
  res.json({ status: 'REJECTED' });
});

// --- Feedback ---
router.get('/feedback', requireAuth, async (req: AuthRequest, res) => {
  const isAdmin = hasPermission(req.appUser!, 'FEEDBACK', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
  const techIdFilter = req.query.technicianId ? Number(req.query.technicianId) : null;
  const minRating = req.query.minRating ? Number(req.query.minRating) : 0;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const conds = [];
  if (!isAdmin) {
    if (req.appUser!.technicianId) {
      conds.push(eq(customerFeedback.technicianId, req.appUser!.technicianId));
    } else if (req.appUser!.customerId) {
      conds.push(eq(customerFeedback.customerId, req.appUser!.customerId));
    } else {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
  } else if (techIdFilter && Number.isFinite(techIdFilter)) {
    conds.push(eq(customerFeedback.technicianId, techIdFilter));
  }
  if (minRating > 0 && Number.isFinite(minRating)) conds.push(gte(customerFeedback.rating, minRating));
  if (search) {
    conds.push(
      or(
        ilike(customerFeedback.comments, `%${search}%`),
        ilike(complaints.complaintNumber, `%${search}%`),
        ilike(customers.fullName, `%${search}%`),
        ilike(technicians.fullName, `%${search}%`)
      )
    );
  }
  const whereClause = conds.length > 0 ? and(...conds) : undefined;

  const [rows, totalRes] = await Promise.all([
    db
      .select({
        id: customerFeedback.id,
        complaintNumber: complaints.complaintNumber,
        customerName: customers.fullName,
        technicianName: technicians.fullName,
        rating: customerFeedback.rating,
        technicianRating: customerFeedback.technicianRating,
        comments: customerFeedback.comments,
        createdAt: customerFeedback.createdAt,
      })
      .from(customerFeedback)
      .leftJoin(complaints, eq(customerFeedback.complaintId, complaints.id))
      .leftJoin(customers, eq(customerFeedback.customerId, customers.id))
      .leftJoin(technicians, eq(customerFeedback.technicianId, technicians.id))
      .where(whereClause)
      .orderBy(desc(customerFeedback.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(customerFeedback)
      .leftJoin(complaints, eq(customerFeedback.complaintId, complaints.id))
      .leftJoin(customers, eq(customerFeedback.customerId, customers.id))
      .leftJoin(technicians, eq(customerFeedback.technicianId, technicians.id))
      .where(whereClause),
  ]);

  res.json({ feedback: rows, total: totalRes[0]?.count ?? 0, page, limit });
});

// --- Notifications ---
router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  const isAdmin = hasPermission(req.appUser!, 'DASHBOARD', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
  const role = typeof req.query.role === 'string' ? req.query.role : 'ALL';
  const readFilter = typeof req.query.isRead === 'string' ? req.query.isRead : 'ALL';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const conds = [];
  if (!isAdmin) {
    if (req.appUser!.roleCode === 'TECHNICIAN') {
      conds.push(eq(notifications.recipientRole, 'TECHNICIAN'));
      if (req.appUser!.technicianId) {
        conds.push(or(eq(notifications.recipientTechnicianId, req.appUser!.technicianId), isNull(notifications.recipientTechnicianId)));
      }
    } else {
      conds.push(eq(notifications.recipientRole, 'CUSTOMER'));
      if (req.appUser!.customerId) {
        conds.push(or(eq(notifications.recipientCustomerId, req.appUser!.customerId), isNull(notifications.recipientCustomerId)));
      }
    }
  } else {
    if (role && role !== 'ALL') conds.push(eq(notifications.recipientRole, role));
  }
  if (readFilter === 'true') conds.push(eq(notifications.isRead, true));
  if (readFilter === 'false') conds.push(eq(notifications.isRead, false));
  if (search) conds.push(or(ilike(notifications.title, `%${search}%`), ilike(notifications.message, `%${search}%`)));
  const whereClause = conds.length > 0 ? and(...conds) : undefined;

  const [rows, totalRes] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(whereClause)
      .orderBy(desc(notifications.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ count: sql<number>`count(*)::int` }).from(notifications).where(whereClause),
  ]);

  res.json({ notifications: rows, total: totalRes[0]?.count ?? 0, page, limit });
});

router.post('/notifications', requireAuth, requirePermission('SETTINGS', 'EDIT'), async (req: AuthRequest, res) => {
  const schema = z.object({
    recipientRole: z.enum(['ADMIN', 'CUSTOMER', 'TECHNICIAN']),
    title: z.string().min(2).max(160),
    message: z.string().min(2).max(600),
    eventType: z.string().max(60).default('ANNOUNCEMENT'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid recipient role, title, and message required.' });
    return;
  }
  await createNotification({
    recipientRole: parsed.data.recipientRole,
    eventType: parsed.data.eventType,
    title: parsed.data.title,
    message: parsed.data.message,
  });
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'SEND_NOTIFICATION', module: 'NOTIFICATIONS', newValue: parsed.data });
  res.status(201).json({ sent: true });
});

router.post('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid notification ID.' });
    return;
  }
  const isAdmin = hasPermission(req.appUser!, 'DASHBOARD', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
  const [notif] = await db.select().from(notifications).where(eq(notifications.id, id)).limit(1);
  if (!notif) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  const canRead =
    isAdmin ||
    (req.appUser!.roleCode === 'TECHNICIAN' &&
      notif.recipientRole === 'TECHNICIAN' &&
      (notif.recipientTechnicianId === null || notif.recipientTechnicianId === req.appUser!.technicianId)) ||
    (req.appUser!.roleCode === 'CUSTOMER' &&
      notif.recipientRole === 'CUSTOMER' &&
      (notif.recipientCustomerId === null || notif.recipientCustomerId === req.appUser!.customerId));
  if (!canRead) {
    res.status(403).json({ error: 'Forbidden: Cannot update this notification.' });
    return;
  }
  await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, id));
  res.json({ read: true });
});

router.post('/notifications/mark-all-read', requireAuth, async (req: AuthRequest, res) => {
  const isAdmin = hasPermission(req.appUser!, 'DASHBOARD', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
  const requestedRole = typeof req.body?.role === 'string' ? req.body.role : 'ADMIN';
  if (isAdmin) {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.recipientRole, requestedRole), eq(notifications.isRead, false)));
    res.json({ read: true });
    return;
  }
  if (req.appUser!.roleCode === 'TECHNICIAN' && req.appUser!.technicianId) {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.recipientRole, 'TECHNICIAN'),
          eq(notifications.isRead, false),
          or(eq(notifications.recipientTechnicianId, req.appUser!.technicianId), isNull(notifications.recipientTechnicianId))
        )
      );
  } else if (req.appUser!.customerId) {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.recipientRole, 'CUSTOMER'),
          eq(notifications.isRead, false),
          or(eq(notifications.recipientCustomerId, req.appUser!.customerId), isNull(notifications.recipientCustomerId))
        )
      );
  }
  res.json({ read: true });
});

// --- Audit Logs (Read-only, append-only) ---
router.get('/audit-logs', requireAuth, requirePermission('AUDIT_LOGS', 'VIEW'), async (req, res) => {
  const moduleFilter = typeof req.query.module === 'string' ? req.query.module : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const startDateParam = typeof req.query.startDate === 'string' ? req.query.startDate : '';
  const endDateParam = typeof req.query.endDate === 'string' ? req.query.endDate : '';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 25)));
  const offset = (page - 1) * limit;

  const conds = [];
  if (moduleFilter && moduleFilter !== 'ALL') conds.push(eq(auditLogs.module, moduleFilter));
  if (search) {
    conds.push(
      or(
        ilike(auditLogs.action, `%${search}%`),
        ilike(auditLogs.username, `%${search}%`),
        ilike(auditLogs.recordId, `%${search}%`)
      )
    );
  }
  if (startDateParam) conds.push(sql`${auditLogs.createdAt} >= ${new Date(startDateParam + 'T00:00:00')}`);
  if (endDateParam) conds.push(sql`${auditLogs.createdAt} <= ${new Date(endDateParam + 'T23:59:59.999')}`);
  const whereClause = conds.length > 0 ? and(...conds) : undefined;

  const [rows, totalRes] = await Promise.all([
    db
      .select()
      .from(auditLogs)
      .where(whereClause)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ count: sql<number>`count(*)::int` }).from(auditLogs).where(whereClause),
  ]);

  res.json({ logs: rows, total: totalRes[0]?.count ?? 0, page, limit });
});

// --- Application Settings ---
router.get('/settings', requireAuth, requirePermission('SETTINGS', 'VIEW'), async (_req, res) => {
  const rows = await db.select().from(applicationSettings).orderBy(asc(applicationSettings.category), asc(applicationSettings.key));
  res.json({ settings: rows });
});

router.put('/settings', requireAuth, requirePermission('SETTINGS', 'EDIT'), async (req: AuthRequest, res) => {
  const schema = z.object({
    updates: z.array(z.object({ key: z.string(), value: z.string().max(500) })),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }

  for (const u of parsed.data.updates) {
    await db
      .update(applicationSettings)
      .set({ value: u.value, updatedAt: new Date() })
      .where(eq(applicationSettings.key, u.key));
  }

  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'UPDATE_SETTINGS', module: 'SETTINGS', newValue: parsed.data.updates });
  res.json({ updated: true });
});

export default router;
