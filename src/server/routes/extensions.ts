import { Router } from 'express';
import { eq, desc, and, gte, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  users,
  customers,
  customerAddresses,
  technicians,
  technicianSkills,
  technicianServiceAreas,
  technicianWallets,
  technicianPenalties,
  complaints,
  payments,
  paymentWebhooks,
  refunds,
  notificationPreferences,
  cashSettlements,
  serviceTypes,
} from '../../db/schema.ts';
import { requireAuth, requirePermission, hasPermission, ensureCustomerProfile, type AuthRequest } from '../../middleware/auth.ts';
import { ACTIVE_JOB_STATUSES, logAudit } from '../../lib/business.ts';

const router = Router();

// Explicit token verification endpoint (useful for Flutter Android/iOS login handshake)
router.post('/auth/verify-token', requireAuth, (req: AuthRequest, res) => {
  const u = req.appUser!;
  res.json({
    authenticated: true,
    user: {
      id: u.id,
      uid: u.uid,
      email: u.email,
      fullName: u.fullName,
      mobile: u.mobile,
      roleCode: u.roleCode,
      roleName: u.roleName,
      customerId: u.customerId,
      technicianId: u.technicianId,
      permissions: Array.from(u.permissions),
    },
  });
});

// Update current user & linked customer profile
router.put('/me/profile', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    fullName: z.string().min(2).max(120).optional(),
    mobile: z.string().min(8).max(20).optional(),
    defaultAddress: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile fields.' });
    return;
  }

  const u = req.appUser!;
  await db
    .update(users)
    .set({
      fullName: parsed.data.fullName ?? u.fullName,
      mobile: parsed.data.mobile ?? u.mobile,
      updatedAt: new Date(),
    })
    .where(eq(users.id, u.id));

  let customerId = u.customerId;
  if (!customerId) {
    customerId = await ensureCustomerProfile(
      { id: u.id, fullName: parsed.data.fullName ?? u.fullName, mobile: parsed.data.mobile ?? u.mobile, email: u.email },
      { defaultAddress: parsed.data.defaultAddress }
    );
    u.customerId = customerId;
  }

  if (customerId) {
    const custUpdate: Partial<typeof customers.$inferInsert> = { updatedAt: new Date() };
    if (parsed.data.fullName) custUpdate.fullName = parsed.data.fullName;
    if (parsed.data.mobile) custUpdate.mobile = parsed.data.mobile;
    if (parsed.data.defaultAddress !== undefined) custUpdate.defaultAddress = parsed.data.defaultAddress;
    await db.update(customers).set(custUpdate).where(eq(customers.id, customerId));
  }

  res.json({ updated: true, customerId });
});

// Customer update & address delete
router.put('/customers/:id', requireAuth, requirePermission('CUSTOMERS', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    fullName: z.string().min(2).max(120).optional(),
    mobile: z.string().min(8).max(20).optional(),
    email: z.string().email().or(z.literal('')).optional(),
    defaultAddress: z.string().max(500).optional(),
    serviceAreaId: z.number().int().nullable().optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid customer update payload.' });
    return;
  }

  const [updated] = await db
    .update(customers)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(customers.id, id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  await logAudit({ userId: req.appUser!.id, username: req.appUser!.fullName, action: 'UPDATE_CUSTOMER', module: 'CUSTOMERS', recordId: updated.customerCode, newValue: parsed.data });
  res.json({ customer: updated });
});

router.delete('/my-addresses/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!req.appUser!.customerId || !Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid address request.' });
    return;
  }
  await db
    .delete(customerAddresses)
    .where(and(eq(customerAddresses.id, id), eq(customerAddresses.customerId, req.appUser!.customerId)));
  res.json({ deleted: true });
});

// Update technician skills & service area assignments
router.put('/technicians/:id/skills-areas', requireAuth, requirePermission('TECHNICIANS', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    skillIds: z.array(z.number().int()).default([]),
    areaIds: z.array(z.number().int()).default([]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid skills/areas payload.' });
    return;
  }

  await db.transaction(async (tx) => {
    await tx.delete(technicianSkills).where(eq(technicianSkills.technicianId, id));
    await tx.delete(technicianServiceAreas).where(eq(technicianServiceAreas.technicianId, id));
    if (parsed.data.skillIds.length > 0) {
      await tx.insert(technicianSkills).values(
        parsed.data.skillIds.map((serviceTypeId) => ({ technicianId: id, serviceTypeId, skillLevel: 'EXPERT' }))
      );
    }
    if (parsed.data.areaIds.length > 0) {
      await tx.insert(technicianServiceAreas).values(
        parsed.data.areaIds.map((serviceAreaId) => ({ technicianId: id, serviceAreaId }))
      );
    }
  });

  res.json({ updated: true });
});

// Dedicated Technician Dashboard KPIs (real PostgreSQL aggregates)
router.get('/technicians/:id/dashboard', requireAuth, async (req: AuthRequest, res) => {
  const techId = Number(req.params.id);
  if (!Number.isFinite(techId)) {
    res.status(400).json({ error: 'Invalid technician ID.' });
    return;
  }
  const isAdmin = hasPermission(req.appUser!, 'TECHNICIANS', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && req.appUser!.technicianId !== techId) {
    res.status(403).json({ error: 'Forbidden: Cannot access another technician dashboard.' });
    return;
  }

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayStr = todayStart.toISOString().slice(0, 10);

  const [techRows, walletRows, allJobs, penalties, settlements] = await Promise.all([
    db.select().from(technicians).where(eq(technicians.id, techId)).limit(1),
    db.select().from(technicianWallets).where(eq(technicianWallets.technicianId, techId)).limit(1),
    db.select().from(complaints).where(eq(complaints.assignedTechnicianId, techId)),
    db.select().from(technicianPenalties).where(and(eq(technicianPenalties.technicianId, techId), eq(technicianPenalties.status, 'APPROVED'))),
    db.select().from(cashSettlements).where(and(eq(cashSettlements.technicianId, techId), eq(cashSettlements.status, 'PENDING'))),
  ]);

  if (!techRows[0]) {
    res.status(404).json({ error: 'Technician not found.' });
    return;
  }

  const todayJobs = allJobs.filter((j) => j.preferredDate === todayStr);
  const completedToday = allJobs.filter((j) => j.completedAt && j.completedAt >= todayStart);
  const todaysEarnings = completedToday.reduce((acc, j) => acc + Number(j.technicianAmount), 0);

  res.json({
    technician: techRows[0],
    kpis: {
      todaysAssignedJobs: todayJobs.length,
      newRequests: allJobs.filter((j) => j.status === 'TECHNICIAN_ASSIGNED').length,
      pendingJobs: allJobs.filter((j) => ['TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED'].includes(j.status)).length,
      activeJobs: allJobs.filter((j) => ACTIVE_JOB_STATUSES.includes(j.status)).length,
      completedJobs: allJobs.filter((j) => ['WORK_COMPLETED', 'COMPLETED', 'PAYMENT_PENDING'].includes(j.status)).length,
      todaysEarnings,
      totalCommission: Number(walletRows[0]?.totalCommission ?? 0),
      currentWalletBalance: Number(walletRows[0]?.currentBalance ?? 0),
      cashPendingSettlement: Number(walletRows[0]?.cashInHand ?? 0),
      pendingSettlementRequests: settlements.reduce((acc, s) => acc + Number(s.amount), 0),
      penaltiesTotal: penalties.reduce((acc, p) => acc + Number(p.amount), 0),
      performanceRating: Number(techRows[0].avgRating),
    },
  });
});

// Technician self-service availability toggle (or Admin update)
router.patch('/technicians/:id/availability', requireAuth, async (req: AuthRequest, res) => {
  const techId = Number(req.params.id);
  if (!Number.isFinite(techId)) {
    res.status(400).json({ error: 'Invalid technician ID.' });
    return;
  }
  const isAdmin = hasPermission(req.appUser!, 'TECHNICIANS', 'EDIT') || req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && req.appUser!.technicianId !== techId) {
    res.status(403).json({ error: 'Forbidden: Cannot update another technician availability.' });
    return;
  }

  const schema = z.object({ status: z.enum(['AVAILABLE', 'OFFLINE']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Status must be AVAILABLE or OFFLINE.' });
    return;
  }

  const [existing] = await db.select().from(technicians).where(eq(technicians.id, techId)).limit(1);
  if (!existing) {
    res.status(404).json({ error: 'Technician not found.' });
    return;
  }
  if (existing.status === 'SUSPENDED' && !isAdmin) {
    res.status(403).json({ error: 'Suspended accounts cannot go online.' });
    return;
  }

  const [updated] = await db
    .update(technicians)
    .set({ status: parsed.data.status, updatedAt: new Date() })
    .where(eq(technicians.id, techId))
    .returning();

  await logAudit({
    userId: req.appUser!.id,
    username: req.appUser!.fullName,
    action: 'UPDATE_AVAILABILITY',
    module: 'TECHNICIANS',
    recordId: existing.employeeCode,
    oldValue: { status: existing.status },
    newValue: { status: parsed.data.status },
  });

  res.json({ technician: updated });
});

// Notification preferences per user
router.get('/notifications/preferences', requireAuth, async (req: AuthRequest, res) => {
  const rows = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, req.appUser!.id))
    .limit(1);

  res.json({
    preferences: rows[0] ?? {
      userId: req.appUser!.id,
      pushEnabled: true,
      emailEnabled: true,
      smsEnabled: false,
      whatsappEnabled: false,
    },
  });
});

router.put('/notifications/preferences', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    pushEnabled: z.boolean(),
    emailEnabled: z.boolean(),
    smsEnabled: z.boolean(),
    whatsappEnabled: z.boolean(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid preferences payload.' });
    return;
  }

  const [pref] = await db
    .insert(notificationPreferences)
    .values({ userId: req.appUser!.id, ...parsed.data, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: notificationPreferences.userId,
      set: { ...parsed.data, updatedAt: new Date() },
    })
    .returning();

  res.json({ preferences: pref });
});

// Admin webhook logs & refund history
router.get('/payments/webhooks', requireAuth, requirePermission('PAYMENTS', 'VIEW'), async (_req, res) => {
  const rows = await db.select().from(paymentWebhooks).orderBy(desc(paymentWebhooks.createdAt)).limit(100);
  res.json({ webhooks: rows });
});

router.get('/refunds', requireAuth, requirePermission('PAYMENTS', 'VIEW'), async (_req, res) => {
  const rows = await db.select().from(refunds).orderBy(desc(refunds.createdAt)).limit(100);
  res.json({ refunds: rows });
});

router.get('/payments/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid payment ID.' });
    return;
  }
  const [pay] = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
  if (!pay) {
    res.status(404).json({ error: 'Payment not found.' });
    return;
  }
  const isAdmin = hasPermission(req.appUser!, 'PAYMENTS', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && pay.customerId !== req.appUser!.customerId) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  res.json({ payment: pay });
});

// Reports summary JSON
router.get('/reports/summary', requireAuth, requirePermission('REPORTS', 'VIEW'), async (req, res) => {
  const days = Math.min(365, Math.max(1, Number(req.query.days || 30)));
  const since = new Date(Date.now() - days * 86400000);

  const [cmps, pays, svcs, techs] = await Promise.all([
    db.select().from(complaints).where(gte(complaints.createdAt, since)),
    db.select().from(payments).where(gte(payments.createdAt, since)),
    db.select().from(serviceTypes),
    db.select().from(technicians),
  ]);

  const byService = svcs.map((s) => {
    const items = cmps.filter((c) => c.serviceTypeId === s.id && !['CANCELLED', 'REJECTED'].includes(c.status));
    return {
      serviceId: s.id,
      serviceName: s.name,
      count: items.length,
      revenue: items.reduce((acc, c) => acc + Number(c.totalAmount), 0),
      technicianShare: items.reduce((acc, c) => acc + Number(c.technicianAmount), 0),
      platformShare: items.reduce((acc, c) => acc + Number(c.platformAmount), 0),
    };
  });

  const validPays = pays.filter((p) => ['SUCCESS', 'VERIFIED'].includes(p.status));

  res.json({
    periodDays: days,
    complaints: {
      total: cmps.length,
      completed: cmps.filter((c) => c.status === 'COMPLETED').length,
      active: cmps.filter((c) => inArrayStatus(c.status)).length,
      cancelled: cmps.filter((c) => c.status === 'CANCELLED').length,
    },
    payments: {
      totalCollected: validPays.reduce((acc, p) => acc + Number(p.amount), 0),
      onlineCollected: validPays.filter((p) => p.paymentMode !== 'CASH').reduce((acc, p) => acc + Number(p.amount), 0),
      cashCollected: validPays.filter((p) => p.paymentMode === 'CASH').reduce((acc, p) => acc + Number(p.amount), 0),
      count: validPays.length,
    },
    byService,
    techniciansCount: techs.length,
  });
});

function inArrayStatus(status: string): boolean {
  return ACTIVE_JOB_STATUSES.includes(status);
}

export default router;
