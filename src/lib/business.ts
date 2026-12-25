import { eq, and, sql, desc, asc, ne, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  complaints,
  complaintStatusHistory,
  technicians,
  technicianAssignments,
  technicianSkills,
  technicianServiceAreas,
  technicianWallets,
  walletTransactions,
  commissionRules,
  serviceTypes,
  notifications,
  auditLogs,
  applicationSettings,
} from '../db/schema.ts';

export const COMPLAINT_STATUSES = [
  'NEW',
  'PENDING_ASSIGNMENT',
  'TECHNICIAN_ASSIGNED',
  'TECHNICIAN_ACCEPTED',
  'TECHNICIAN_ON_THE_WAY',
  'TECHNICIAN_ARRIVED',
  'WORK_STARTED',
  'WORK_COMPLETED',
  'PAYMENT_PENDING',
  'COMPLETED',
  'CANCELLED',
  'REJECTED',
] as const;

export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const ACTIVE_JOB_STATUSES = [
  'TECHNICIAN_ASSIGNED',
  'TECHNICIAN_ACCEPTED',
  'TECHNICIAN_ON_THE_WAY',
  'TECHNICIAN_ARRIVED',
  'WORK_STARTED',
];

export function formatINR(amount: number | string): string {
  const n = Number(amount || 0);
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export async function getSetting(key: string, fallback: string): Promise<string> {
  const rows = await db
    .select({ value: applicationSettings.value })
    .from(applicationSettings)
    .where(eq(applicationSettings.key, key))
    .limit(1);
  return rows[0]?.value ?? fallback;
}

export async function logAudit(params: {
  userId?: number | null;
  username: string;
  action: string;
  module: string;
  recordId?: string | number;
  oldValue?: unknown;
  newValue?: unknown;
  ipAddress?: string;
}) {
  try {
    await db.insert(auditLogs).values({
      userId: params.userId ?? null,
      username: params.username,
      action: params.action,
      module: params.module,
      recordId: params.recordId !== undefined ? String(params.recordId) : '',
      oldValue: params.oldValue ?? null,
      newValue: params.newValue ?? null,
      ipAddress: params.ipAddress ?? '',
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export async function createNotification(params: {
  recipientRole: 'ADMIN' | 'CUSTOMER' | 'TECHNICIAN';
  recipientUserId?: number | null;
  recipientCustomerId?: number | null;
  recipientTechnicianId?: number | null;
  eventType: string;
  title: string;
  message: string;
  complaintId?: number | null;
  channel?: string;
}) {
  try {
    await db.insert(notifications).values({
      recipientRole: params.recipientRole,
      recipientUserId: params.recipientUserId ?? null,
      recipientCustomerId: params.recipientCustomerId ?? null,
      recipientTechnicianId: params.recipientTechnicianId ?? null,
      channel: params.channel ?? 'IN_APP',
      eventType: params.eventType,
      title: params.title,
      message: params.message,
      complaintId: params.complaintId ?? null,
      isRead: false,
      deliveryStatus: 'DELIVERED',
    });
  } catch (err) {
    console.error('Notification insert failed:', err);
  }
}

export async function generateComplaintNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `ACR-${year}-`;
  const last = await db
    .select({ complaintNumber: complaints.complaintNumber })
    .from(complaints)
    .orderBy(desc(complaints.id))
    .limit(1);

  let nextNum = 1;
  if (last[0]?.complaintNumber) {
    const match = last[0].complaintNumber.match(/(\d+)$/);
    if (match) nextNum = Number(match[1]) + 1;
  }
  return `${prefix}${String(nextNum).padStart(6, '0')}`;
}

export async function generateSequenceCode(prefix: string, randomLen = 6): Promise<string> {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(Math.random() * Math.pow(10, randomLen))
    .toString()
    .padStart(randomLen, '0');
  return `${prefix}-${datePart}-${rand}`;
}

/**
 * Resolve financial split using commission rules priority:
 * Technician-specific > Area-specific > Service-specific > Service Master defaults.
 */
export async function calculatePricingSnapshot(params: {
  serviceTypeId: number;
  serviceAreaId?: number | null;
  technicianId?: number | null;
}): Promise<{
  customerCharge: number;
  technicianAmount: number;
  platformAmount: number;
}> {
  const svcRows = await db
    .select()
    .from(serviceTypes)
    .where(eq(serviceTypes.id, params.serviceTypeId))
    .limit(1);

  if (!svcRows[0]) {
    throw new Error('Selected service type not found.');
  }

  const svc = svcRows[0];
  const customerCharge = Number(svc.customerCharge);
  let technicianAmount = Number(svc.technicianAmount);

  // Check active commission rules ordered by priority DESC
  const rules = await db
    .select()
    .from(commissionRules)
    .where(eq(commissionRules.isActive, true))
    .orderBy(desc(commissionRules.priority), desc(commissionRules.id));

  const matchedRule = rules.find((rule) => {
    if (rule.scope === 'TECHNICIAN' && params.technicianId && rule.technicianId === params.technicianId) {
      if (!rule.serviceTypeId || rule.serviceTypeId === params.serviceTypeId) return true;
    }
    if (rule.scope === 'AREA' && params.serviceAreaId && rule.serviceAreaId === params.serviceAreaId) {
      if (!rule.serviceTypeId || rule.serviceTypeId === params.serviceTypeId) return true;
    }
    if (rule.scope === 'SERVICE' && rule.serviceTypeId === params.serviceTypeId) {
      return true;
    }
    return false;
  });

  if (matchedRule) {
    const val = Number(matchedRule.technicianValue);
    technicianAmount =
      matchedRule.calcType === 'PERCENTAGE'
        ? Math.round((customerCharge * val) / 100 * 100) / 100
        : Math.min(val, customerCharge);
  }

  technicianAmount = Math.max(0, Math.min(technicianAmount, customerCharge));
  const platformAmount = Math.round((customerCharge - technicianAmount) * 100) / 100;

  return { customerCharge, technicianAmount, platformAmount };
}

/**
 * Atomic double-entry wallet ledger posting.
 * Never directly overwrites wallet balance without creating a ledger transaction.
 */
export async function postWalletTransaction(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  params: {
    technicianId: number;
    complaintId?: number | null;
    transactionType:
      | 'CREDIT'
      | 'DEBIT'
      | 'COMMISSION'
      | 'PENALTY'
      | 'CASH_COLLECTION'
      | 'CASH_SETTLEMENT'
      | 'REFUND'
      | 'MANUAL_ADJUSTMENT';
    creditAmount?: number;
    debitAmount?: number;
    cashInHandDelta?: number;
    onlineCollectedDelta?: number;
    referenceNumber?: string;
    idempotencyKey?: string;
    remarks?: string;
    createdByUserId?: number | null;
    createdByName?: string;
  }
) {
  // Idempotency check
  if (params.idempotencyKey) {
    const existing = await tx
      .select()
      .from(walletTransactions)
      .where(eq(walletTransactions.idempotencyKey, params.idempotencyKey))
      .limit(1);
    if (existing[0]) {
      return existing[0];
    }
  }

  // Ensure wallet exists
  let walletRows = await tx
    .select()
    .from(technicianWallets)
    .where(eq(technicianWallets.technicianId, params.technicianId))
    .for('update');

  if (!walletRows[0]) {
    await tx
      .insert(technicianWallets)
      .values({ technicianId: params.technicianId })
      .onConflictDoNothing();
    walletRows = await tx
      .select()
      .from(technicianWallets)
      .where(eq(technicianWallets.technicianId, params.technicianId))
      .for('update');
  }

  const wallet = walletRows[0];
  const prevBalance = Number(wallet.currentBalance);
  const credit = Math.round((params.creditAmount ?? 0) * 100) / 100;
  const debit = Math.round((params.debitAmount ?? 0) * 100) / 100;
  const newBalance = Math.round((prevBalance + credit - debit) * 100) / 100;

  const txNumber = await generateSequenceCode('WTX', 5);

  const [ledgerEntry] = await tx
    .insert(walletTransactions)
    .values({
      transactionNumber: txNumber,
      technicianId: params.technicianId,
      walletId: wallet.id,
      complaintId: params.complaintId ?? null,
      transactionType: params.transactionType,
      creditAmount: credit.toFixed(2),
      debitAmount: debit.toFixed(2),
      previousBalance: prevBalance.toFixed(2),
      newBalance: newBalance.toFixed(2),
      referenceNumber: params.referenceNumber ?? '',
      idempotencyKey: params.idempotencyKey ?? null,
      remarks: params.remarks ?? '',
      createdByUserId: params.createdByUserId ?? null,
      createdByName: params.createdByName ?? 'System',
    })
    .returning();

  const newTotalCredit = Math.round((Number(wallet.totalCredit) + credit) * 100) / 100;
  const newTotalDebit = Math.round((Number(wallet.totalDebit) + debit) * 100) / 100;
  const newTotalCommission =
    params.transactionType === 'COMMISSION'
      ? Math.round((Number(wallet.totalCommission) + credit) * 100) / 100
      : Number(wallet.totalCommission);
  const newTotalPenalties =
    params.transactionType === 'PENALTY'
      ? Math.round((Number(wallet.totalPenalties) + debit) * 100) / 100
      : Number(wallet.totalPenalties);
  const newCashInHand = Math.max(
    0,
    Math.round((Number(wallet.cashInHand) + (params.cashInHandDelta ?? 0)) * 100) / 100
  );
  const newOnlineCollected = Math.round(
    (Number(wallet.onlineCollected) + (params.onlineCollectedDelta ?? 0)) * 100
  ) / 100;

  await tx
    .update(technicianWallets)
    .set({
      currentBalance: newBalance.toFixed(2),
      totalCredit: newTotalCredit.toFixed(2),
      totalDebit: newTotalDebit.toFixed(2),
      totalCommission: newTotalCommission.toFixed(2),
      totalPenalties: newTotalPenalties.toFixed(2),
      cashInHand: newCashInHand.toFixed(2),
      onlineCollected: newOnlineCollected.toFixed(2),
      updatedAt: new Date(),
    })
    .where(eq(technicianWallets.id, wallet.id));

  return ledgerEntry;
}

/**
 * Intelligent Automatic Technician Assignment Engine.
 * Considers: active/verified status, availability, service area, skills,
 * current workload, rating, and acceptance/rejection ratio.
 * Excludes technicians who previously rejected or timed out on this complaint.
 */
export async function runAutoAssignment(
  complaintId: number,
  actorName = 'Auto Assignment Engine',
  actorUserId?: number | null
): Promise<{ assigned: boolean; technician?: typeof technicians.$inferSelect; score?: number; reason?: string }> {
  const [complaint] = await db.select().from(complaints).where(eq(complaints.id, complaintId)).limit(1);
  if (!complaint) {
    return { assigned: false, reason: 'Complaint not found' };
  }

  if (['COMPLETED', 'CANCELLED', 'REJECTED'].includes(complaint.status)) {
    return { assigned: false, reason: 'Complaint is already closed' };
  }

  // Already assigned/accepted? Guard against double assignment
  if (
    complaint.assignedTechnicianId &&
    ['TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'TECHNICIAN_ON_THE_WAY', 'TECHNICIAN_ARRIVED', 'WORK_STARTED'].includes(
      complaint.status
    )
  ) {
    return { assigned: false, reason: 'Complaint is already assigned to an active technician' };
  }

  const timeoutMinutes = Number(await getSetting('AUTO_ASSIGN_TIMEOUT_MINUTES', '15'));
  const expiresAt = new Date(Date.now() + timeoutMinutes * 60 * 1000);

  // Technicians who already rejected or timed out for this complaint
  const priorAssignments = await db
    .select()
    .from(technicianAssignments)
    .where(eq(technicianAssignments.complaintId, complaintId));

  const excludedTechIds = new Set(
    priorAssignments
      .filter((a) => ['REJECTED', 'TIMEOUT', 'PENDING'].includes(a.status))
      .map((a) => a.technicianId)
  );

  // All eligible active & verified technicians
  const allTechs = await db
    .select()
    .from(technicians)
    .where(and(eq(technicians.isActive, true), eq(technicians.isVerified, true), ne(technicians.status, 'SUSPENDED')));

  if (allTechs.length === 0) {
    await db
      .update(complaints)
      .set({ status: 'PENDING_ASSIGNMENT', updatedAt: new Date() })
      .where(eq(complaints.id, complaintId));
    return { assigned: false, reason: 'No active verified technicians available' };
  }

  // Fetch skills, service areas, and active job counts
  const skills = await db.select().from(technicianSkills);
  const areas = await db.select().from(technicianServiceAreas);
  const activeJobs = await db
    .select({ assignedTechnicianId: complaints.assignedTechnicianId })
    .from(complaints)
    .where(inArray(complaints.status, ACTIVE_JOB_STATUSES));

  const workloadMap = new Map<number, number>();
  for (const job of activeJobs) {
    if (job.assignedTechnicianId) {
      workloadMap.set(job.assignedTechnicianId, (workloadMap.get(job.assignedTechnicianId) ?? 0) + 1);
    }
  }

  const candidates = allTechs
    .filter((t) => !excludedTechIds.has(t.id) && t.status !== 'OFFLINE')
    .map((tech) => {
      const currentLoad = workloadMap.get(tech.id) ?? 0;
      const hasSkill = skills.some((s) => s.technicianId === tech.id && s.serviceTypeId === complaint.serviceTypeId);
      const hasArea =
        !complaint.serviceAreaId ||
        areas.some((a) => a.technicianId === tech.id && a.serviceAreaId === complaint.serviceAreaId);
      const totalResp = tech.acceptedCount + tech.rejectedCount;
      const acceptRate = totalResp > 0 ? tech.acceptedCount / totalResp : 0.9;
      const rating = Number(tech.avgRating || 4.5);

      let score = 0;
      if (tech.status === 'AVAILABLE') score += 30;
      if (hasSkill) score += 25;
      if (hasArea) score += 20;
      score += Math.max(0, (tech.maxActiveJobs - currentLoad) * 6);
      score += rating * 4;
      score += acceptRate * 15;

      return {
        tech,
        score: Math.round(score * 100) / 100,
        currentLoad,
        eligible: currentLoad < tech.maxActiveJobs,
      };
    })
    .filter((c) => c.eligible)
    .sort((a, b) => b.score - a.score);

  if (candidates.length === 0) {
    await db
      .update(complaints)
      .set({ status: 'PENDING_ASSIGNMENT', updatedAt: new Date() })
      .where(eq(complaints.id, complaintId));

    await createNotification({
      recipientRole: 'ADMIN',
      eventType: 'COMPLAINT_ESCALATION',
      title: `No Technician Available — ${complaint.complaintNumber}`,
      message: `Auto-assignment could not find an eligible technician. Please assign manually.`,
      complaintId,
    });

    return { assigned: false, reason: 'No eligible technicians with capacity available. Admin notified.' };
  }

  const best = candidates[0];
  const attemptNumber = priorAssignments.length + 1;

  await db.transaction(async (tx) => {
    // Supersede any stale pending assignments
    await tx
      .update(technicianAssignments)
      .set({ status: 'SUPERSEDED' })
      .where(and(eq(technicianAssignments.complaintId, complaintId), eq(technicianAssignments.status, 'PENDING')));

    await tx.insert(technicianAssignments).values({
      complaintId,
      technicianId: best.tech.id,
      assignmentType: 'AUTO',
      score: best.score.toFixed(2),
      status: 'PENDING',
      attemptNumber,
      expiresAt,
      assignedByUserId: actorUserId ?? null,
    });

    // Apply technician-specific commission rule if configured
    const pricing = await calculatePricingSnapshot({
      serviceTypeId: complaint.serviceTypeId,
      serviceAreaId: complaint.serviceAreaId,
      technicianId: best.tech.id,
    });
    const extra = Number(complaint.additionalCharges) + Number(complaint.partsCharge);
    const total = Number(complaint.baseCharge) + extra;

    await tx
      .update(complaints)
      .set({
        assignedTechnicianId: best.tech.id,
        status: 'TECHNICIAN_ASSIGNED',
        technicianAmount: pricing.technicianAmount.toFixed(2),
        platformAmount: Math.max(0, total - pricing.technicianAmount).toFixed(2),
        updatedAt: new Date(),
      })
      .where(eq(complaints.id, complaintId));

    await tx.insert(complaintStatusHistory).values({
      complaintId,
      fromStatus: complaint.status,
      toStatus: 'TECHNICIAN_ASSIGNED',
      changedByUserId: actorUserId ?? null,
      changedByName: actorName,
      notes: `Auto-assigned to ${best.tech.fullName} (Score: ${best.score}, Attempt #${attemptNumber}, Timeout: ${timeoutMinutes}m)`,
    });
  });

  await createNotification({
    recipientRole: 'TECHNICIAN',
    recipientTechnicianId: best.tech.id,
    eventType: 'NEW_COMPLAINT_REQUEST',
    title: `New Job Request: ${complaint.complaintNumber}`,
    message: `Assigned to you for ${complaint.preferredDate} at ${complaint.preferredTime}. Please accept within ${timeoutMinutes} minutes.`,
    complaintId,
  });

  await createNotification({
    recipientRole: 'CUSTOMER',
    recipientCustomerId: complaint.customerId,
    eventType: 'TECHNICIAN_ASSIGNED',
    title: `Technician Assigned — ${complaint.complaintNumber}`,
    message: `${best.tech.fullName} has been assigned to your service request.`,
    complaintId,
  });

  await logAudit({
    userId: actorUserId,
    username: actorName,
    action: 'AUTO_ASSIGN',
    module: 'COMPLAINTS',
    recordId: complaint.complaintNumber,
    newValue: { technicianId: best.tech.id, technicianName: best.tech.fullName, score: best.score },
  });

  return { assigned: true, technician: best.tech, score: best.score };
}

/**
 * Process expired PENDING technician assignment requests.
 * Marks expired rows TIMEOUT, resets complaint to PENDING_ASSIGNMENT,
 * and either retries auto-assignment (up to AUTO_ASSIGN_MAX_RETRIES) or escalates to Admin.
 */
export async function processAssignmentTimeouts(actorName = 'Timeout Scheduler', actorUserId?: number | null): Promise<{
  processed: number;
  reassigned: number;
  escalated: number;
}> {
  const maxRetries = Number(await getSetting('AUTO_ASSIGN_MAX_RETRIES', '3'));
  const now = new Date();

  const expired = await db
    .select()
    .from(technicianAssignments)
    .where(and(eq(technicianAssignments.status, 'PENDING'), sql`${technicianAssignments.expiresAt} IS NOT NULL AND ${technicianAssignments.expiresAt} <= ${now}`));

  let reassigned = 0;
  let escalated = 0;

  for (const assignment of expired) {
    const [cmp] = await db.select().from(complaints).where(eq(complaints.id, assignment.complaintId)).limit(1);
    if (!cmp || cmp.status !== 'TECHNICIAN_ASSIGNED') {
      await db.update(technicianAssignments).set({ status: 'SUPERSEDED' }).where(eq(technicianAssignments.id, assignment.id));
      continue;
    }

    await db.transaction(async (tx) => {
      await tx
        .update(technicianAssignments)
        .set({ status: 'TIMEOUT', respondedAt: now, rejectionReason: 'Request timed out' })
        .where(eq(technicianAssignments.id, assignment.id));

      await tx
        .update(complaints)
        .set({ assignedTechnicianId: null, status: 'PENDING_ASSIGNMENT', updatedAt: now })
        .where(eq(complaints.id, cmp.id));

      await tx
        .update(technicians)
        .set({ rejectedCount: sql`${technicians.rejectedCount} + 1` })
        .where(eq(technicians.id, assignment.technicianId));

      await tx.insert(complaintStatusHistory).values({
        complaintId: cmp.id,
        fromStatus: cmp.status,
        toStatus: 'PENDING_ASSIGNMENT',
        changedByUserId: actorUserId ?? null,
        changedByName: actorName,
        notes: `Assignment attempt #${assignment.attemptNumber} timed out.`,
      });
    });

    if (assignment.attemptNumber < maxRetries) {
      const next = await runAutoAssignment(cmp.id, actorName, actorUserId);
      if (next.assigned) {
        reassigned += 1;
      } else {
        escalated += 1;
      }
    } else {
      escalated += 1;
      await createNotification({
        recipientRole: 'ADMIN',
        eventType: 'COMPLAINT_ESCALATION',
        title: `Assignment Timeout Escalation — ${cmp.complaintNumber}`,
        message: `Maximum auto-assignment attempts (${maxRetries}) reached. Please assign manually.`,
        complaintId: cmp.id,
      });
    }

    await logAudit({
      userId: actorUserId,
      username: actorName,
      action: 'ASSIGNMENT_TIMEOUT',
      module: 'COMPLAINTS',
      recordId: cmp.complaintNumber,
      newValue: { timedOutTechId: assignment.technicianId, attemptNumber: assignment.attemptNumber },
    });
  }

  return { processed: expired.length, reassigned, escalated };
}

