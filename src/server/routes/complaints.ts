import { Router } from 'express';
import { eq, desc, and, sql, ilike, or, asc, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  complaints,
  complaintStatusHistory,
  complaintAttachments,
  complaintWorkDetails,
  complaintParts,
  technicianAssignments,
  customers,
  customerAddresses,
  technicians,
  serviceTypes,
  acBrands,
  acTypes,
  serviceAreas,
  spareParts,
  payments,
  customerFeedback,
  applicationSettings,
} from '../../db/schema.ts';
import { requireAuth, requirePermission, hasPermission, ensureCustomerProfile, type AuthRequest } from '../../middleware/auth.ts';
import {
  generateComplaintNumber,
  calculatePricingSnapshot,
  runAutoAssignment,
  processAssignmentTimeouts,
  createNotification,
  logAudit,
  ACTIVE_JOB_STATUSES,
} from '../../lib/business.ts';

const router = Router();

// List complaints with filters & pagination
router.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const scope = typeof req.query.scope === 'string' ? req.query.scope : '';
    const techIdParam = req.query.technicianId ? Number(req.query.technicianId) : null;
    const serviceTypeIdParam = req.query.serviceTypeId ? Number(req.query.serviceTypeId) : null;
    const serviceAreaIdParam = req.query.serviceAreaId ? Number(req.query.serviceAreaId) : null;
    const paymentStatusFilter = typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus : '';
    const startDateParam = typeof req.query.startDate === 'string' ? req.query.startDate : '';
    const endDateParam = typeof req.query.endDate === 'string' ? req.query.endDate : '';
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const offset = (page - 1) * limit;

    const conditions = [];

    // Role / scope isolation
    const isPrivileged = hasPermission(req.appUser!, 'COMPLAINTS', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
    if (scope === 'customer' || (!isPrivileged && !req.appUser!.technicianId)) {
      if (!req.appUser!.customerId) {
        res.json({ complaints: [], total: 0, page, limit });
        return;
      }
      conditions.push(eq(complaints.customerId, req.appUser!.customerId));
    } else if (scope === 'technician') {
      const targetTechId = isPrivileged && techIdParam ? techIdParam : req.appUser!.technicianId;
      if (!targetTechId) {
        res.json({ complaints: [], total: 0, page, limit });
        return;
      }
      conditions.push(eq(complaints.assignedTechnicianId, targetTechId));
    } else if (isPrivileged && techIdParam && Number.isFinite(techIdParam)) {
      conditions.push(eq(complaints.assignedTechnicianId, techIdParam));
    }

    if (statusFilter === 'ACTIVE') {
      conditions.push(inArray(complaints.status, ACTIVE_JOB_STATUSES));
    } else if (statusFilter && statusFilter !== 'ALL') {
      conditions.push(eq(complaints.status, statusFilter));
    }

    if (serviceTypeIdParam && Number.isFinite(serviceTypeIdParam)) {
      conditions.push(eq(complaints.serviceTypeId, serviceTypeIdParam));
    }
    if (serviceAreaIdParam && Number.isFinite(serviceAreaIdParam)) {
      conditions.push(eq(complaints.serviceAreaId, serviceAreaIdParam));
    }
    if (paymentStatusFilter && paymentStatusFilter !== 'ALL') {
      conditions.push(eq(complaints.paymentStatus, paymentStatusFilter));
    }
    if (startDateParam) {
      conditions.push(sql`${complaints.createdAt} >= ${new Date(startDateParam + 'T00:00:00')}`);
    }
    if (endDateParam) {
      conditions.push(sql`${complaints.createdAt} <= ${new Date(endDateParam + 'T23:59:59.999')}`);
    }

    if (search) {
      conditions.push(
        or(
          ilike(complaints.complaintNumber, `%${search}%`),
          ilike(complaints.description, `%${search}%`),
          ilike(complaints.mobileSnapshot, `%${search}%`),
          ilike(customers.fullName, `%${search}%`)
        )
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await db
      .select({
        id: complaints.id,
        complaintNumber: complaints.complaintNumber,
        customerId: complaints.customerId,
        customerName: customers.fullName,
        mobile: complaints.mobileSnapshot,
        address: complaints.addressSnapshot,
        addressId: complaints.addressId,
        addressLat: customerAddresses.latitude,
        addressLng: customerAddresses.longitude,
        serviceAreaId: complaints.serviceAreaId,
        serviceAreaName: serviceAreas.name,
        acTypeId: complaints.acTypeId,
        acTypeName: acTypes.name,
        acBrandId: complaints.acBrandId,
        acBrandName: acBrands.name,
        serviceTypeId: complaints.serviceTypeId,
        serviceTypeName: serviceTypes.name,
        description: complaints.description,
        preferredDate: complaints.preferredDate,
        preferredTime: complaints.preferredTime,
        baseCharge: complaints.baseCharge,
        additionalCharges: complaints.additionalCharges,
        partsCharge: complaints.partsCharge,
        totalAmount: complaints.totalAmount,
        technicianAmount: complaints.technicianAmount,
        platformAmount: complaints.platformAmount,
        assignedTechnicianId: complaints.assignedTechnicianId,
        technicianName: technicians.fullName,
        technicianMobile: technicians.mobile,
        technicianRating: technicians.avgRating,
        technicianLat: technicians.currentLat,
        technicianLng: technicians.currentLng,
        paymentStatus: complaints.paymentStatus,
        status: complaints.status,
        customerConfirmed: complaints.customerConfirmed,
        commissionSettled: complaints.commissionSettled,
        createdAt: complaints.createdAt,
        updatedAt: complaints.updatedAt,
      })
      .from(complaints)
      .leftJoin(customers, eq(complaints.customerId, customers.id))
      .leftJoin(customerAddresses, eq(complaints.addressId, customerAddresses.id))
      .leftJoin(serviceAreas, eq(complaints.serviceAreaId, serviceAreas.id))
      .leftJoin(acTypes, eq(complaints.acTypeId, acTypes.id))
      .leftJoin(acBrands, eq(complaints.acBrandId, acBrands.id))
      .leftJoin(serviceTypes, eq(complaints.serviceTypeId, serviceTypes.id))
      .leftJoin(technicians, eq(complaints.assignedTechnicianId, technicians.id))
      .where(whereClause)
      .orderBy(desc(complaints.createdAt))
      .limit(limit)
      .offset(offset);

    const totalRes = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(complaints)
      .leftJoin(customers, eq(complaints.customerId, customers.id))
      .where(whereClause);

    res.json({ complaints: rows, total: totalRes[0]?.count ?? 0, page, limit });
  } catch (err) {
    console.error('List complaints error:', err);
    res.status(500).json({ error: 'Failed to load complaints.' });
  }
});

// Get full complaint detail
router.get('/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid complaint ID' });
      return;
    }

    const [row] = await db
      .select({
        id: complaints.id,
        complaintNumber: complaints.complaintNumber,
        customerId: complaints.customerId,
        customerName: customers.fullName,
        customerEmail: customers.email,
        mobile: complaints.mobileSnapshot,
        address: complaints.addressSnapshot,
        addressId: complaints.addressId,
        addressLat: customerAddresses.latitude,
        addressLng: customerAddresses.longitude,
        serviceAreaId: complaints.serviceAreaId,
        serviceAreaName: serviceAreas.name,
        acTypeId: complaints.acTypeId,
        acTypeName: acTypes.name,
        acBrandId: complaints.acBrandId,
        acBrandName: acBrands.name,
        serviceTypeId: complaints.serviceTypeId,
        serviceTypeName: serviceTypes.name,
        description: complaints.description,
        remarks: complaints.remarks,
        preferredDate: complaints.preferredDate,
        preferredTime: complaints.preferredTime,
        baseCharge: complaints.baseCharge,
        additionalCharges: complaints.additionalCharges,
        partsCharge: complaints.partsCharge,
        totalAmount: complaints.totalAmount,
        technicianAmount: complaints.technicianAmount,
        platformAmount: complaints.platformAmount,
        assignedTechnicianId: complaints.assignedTechnicianId,
        technicianName: technicians.fullName,
        technicianMobile: technicians.mobile,
        technicianCode: technicians.employeeCode,
        technicianRating: technicians.avgRating,
        technicianLat: technicians.currentLat,
        technicianLng: technicians.currentLng,
        paymentStatus: complaints.paymentStatus,
        status: complaints.status,
        customerConfirmed: complaints.customerConfirmed,
        cancellationReason: complaints.cancellationReason,
        commissionSettled: complaints.commissionSettled,
        completedAt: complaints.completedAt,
        createdAt: complaints.createdAt,
        updatedAt: complaints.updatedAt,
      })
      .from(complaints)
      .leftJoin(customers, eq(complaints.customerId, customers.id))
      .leftJoin(customerAddresses, eq(complaints.addressId, customerAddresses.id))
      .leftJoin(serviceAreas, eq(complaints.serviceAreaId, serviceAreas.id))
      .leftJoin(acTypes, eq(complaints.acTypeId, acTypes.id))
      .leftJoin(acBrands, eq(complaints.acBrandId, acBrands.id))
      .leftJoin(serviceTypes, eq(complaints.serviceTypeId, serviceTypes.id))
      .leftJoin(technicians, eq(complaints.assignedTechnicianId, technicians.id))
      .where(eq(complaints.id, id))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Complaint not found' });
      return;
    }

    const isAdmin = hasPermission(req.appUser!, 'COMPLAINTS', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
    if (!isAdmin && row.customerId !== req.appUser!.customerId && row.assignedTechnicianId !== req.appUser!.technicianId) {
      res.status(403).json({ error: 'Forbidden: You do not have access to this complaint.' });
      return;
    }

    const [timeline, assignments, workDetails, partsUsed, attachments, paymentList, feedbackList] = await Promise.all([
      db.select().from(complaintStatusHistory).where(eq(complaintStatusHistory.complaintId, id)).orderBy(asc(complaintStatusHistory.createdAt)),
      db
        .select({
          id: technicianAssignments.id,
          technicianId: technicianAssignments.technicianId,
          technicianName: technicians.fullName,
          assignmentType: technicianAssignments.assignmentType,
          score: technicianAssignments.score,
          status: technicianAssignments.status,
          attemptNumber: technicianAssignments.attemptNumber,
          rejectionReason: technicianAssignments.rejectionReason,
          createdAt: technicianAssignments.createdAt,
        })
        .from(technicianAssignments)
        .leftJoin(technicians, eq(technicianAssignments.technicianId, technicians.id))
        .where(eq(technicianAssignments.complaintId, id))
        .orderBy(desc(technicianAssignments.createdAt)),
      db.select().from(complaintWorkDetails).where(eq(complaintWorkDetails.complaintId, id)).limit(1),
      db.select().from(complaintParts).where(eq(complaintParts.complaintId, id)),
      db.select().from(complaintAttachments).where(eq(complaintAttachments.complaintId, id)),
      db.select().from(payments).where(eq(payments.complaintId, id)).orderBy(desc(payments.createdAt)),
      db.select().from(customerFeedback).where(eq(customerFeedback.complaintId, id)).limit(1),
    ]);

    res.json({
      complaint: row,
      timeline,
      assignments,
      workDetails: workDetails[0] ?? null,
      partsUsed,
      attachments,
      payments: paymentList,
      feedback: feedbackList[0] ?? null,
    });
  } catch (err) {
    console.error('Complaint detail error:', err);
    res.status(500).json({ error: 'Failed to load complaint details.' });
  }
});

// Create new complaint
const createComplaintSchema = z.object({
  customerId: z.number().int().optional(),
  addressId: z.number().int().positive().nullable().optional(),
  serviceAreaId: z.number().int().nullable().optional(),
  acTypeId: z.number().int(),
  acBrandId: z.number().int(),
  serviceTypeId: z.number().int(),
  addressSnapshot: z.string().min(5).max(500),
  mobileSnapshot: z.string().min(8).max(20),
  latitude: z.number().finite().min(-90).max(90).nullable().optional(),
  longitude: z.number().finite().min(-180).max(180).nullable().optional(),
  city: z.string().max(80).optional(),
  pincode: z.string().max(12).optional(),
  description: z.string().min(5).max(1500),
  remarks: z.string().max(500).optional(),
  preferredDate: z.string().min(4).max(30),
  preferredTime: z.string().min(2).max(50),
  autoAssign: z.boolean().default(true),
  attachments: z
    .array(
      z.object({
        fileName: z.string().max(120),
        mimeType: z.string().refine((m) => ['image/jpeg', 'image/png', 'image/webp'].includes(m), 'Only JPEG/PNG/WebP allowed'),
        dataUrl: z.string().max(2_500_000).refine((u) => u.startsWith('data:image/'), 'Invalid image data URL'),
      })
    )
    .max(3)
    .optional(),
});

router.post('/', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createComplaintSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required complaint fields.', details: parsed.error.issues });
    return;
  }

  try {
    const d = parsed.data;
    const isAdmin = hasPermission(req.appUser!, 'COMPLAINTS', 'ADD') || req.appUser!.roleCode === 'SUPER_ADMIN';
    let targetCustomerId = isAdmin && d.customerId ? d.customerId : req.appUser!.customerId;

    // Ensure the current user has a personal customer profile (collision-free across all roles)
    if (!targetCustomerId) {
      targetCustomerId = await ensureCustomerProfile(req.appUser!, {
        mobile: d.mobileSnapshot,
        defaultAddress: d.addressSnapshot,
        serviceAreaId: d.serviceAreaId ?? null,
      });
      req.appUser!.customerId = targetCustomerId;
    }

    if (!targetCustomerId) {
      res.status(400).json({ error: 'Unable to resolve customer profile for booking.' });
      return;
    }

    const pricing = await calculatePricingSnapshot({
      serviceTypeId: d.serviceTypeId,
      serviceAreaId: d.serviceAreaId,
    });

    let resolvedAddressId: number | null = null;
    if (d.addressId) {
      const [addrRow] = await db
        .select({ id: customerAddresses.id })
        .from(customerAddresses)
        .where(and(eq(customerAddresses.id, d.addressId), eq(customerAddresses.customerId, targetCustomerId)))
        .limit(1);
      if (addrRow) resolvedAddressId = addrRow.id;
    } else if (d.latitude != null && d.longitude != null) {
      const [pinnedAddr] = await db
        .insert(customerAddresses)
        .values({
          customerId: targetCustomerId,
          label: 'Booking Pin',
          addressLine: d.addressSnapshot,
          city: d.city?.trim() || 'Ahmedabad',
          pincode: d.pincode?.trim() || '380054',
          serviceAreaId: d.serviceAreaId ?? null,
          latitude: d.latitude.toFixed(7),
          longitude: d.longitude.toFixed(7),
          isDefault: false,
        })
        .returning({ id: customerAddresses.id });
      resolvedAddressId = pinnedAddr?.id ?? null;
    }

    const complaintNumber = await generateComplaintNumber();

    const [created] = await db
      .insert(complaints)
      .values({
        complaintNumber,
        customerId: targetCustomerId,
        addressId: resolvedAddressId,
        serviceAreaId: d.serviceAreaId ?? null,
        acTypeId: d.acTypeId,
        acBrandId: d.acBrandId,
        serviceTypeId: d.serviceTypeId,
        addressSnapshot: d.addressSnapshot,
        mobileSnapshot: d.mobileSnapshot,
        description: d.description,
        remarks: d.remarks ?? '',
        preferredDate: d.preferredDate,
        preferredTime: d.preferredTime,
        baseCharge: pricing.customerCharge.toFixed(2),
        additionalCharges: '0.00',
        partsCharge: '0.00',
        totalAmount: pricing.customerCharge.toFixed(2),
        technicianAmount: pricing.technicianAmount.toFixed(2),
        platformAmount: pricing.platformAmount.toFixed(2),
        status: 'NEW',
        paymentStatus: 'PENDING',
      })
      .returning();

    await db.insert(complaintStatusHistory).values({
      complaintId: created.id,
      fromStatus: '',
      toStatus: 'NEW',
      changedByUserId: req.appUser!.id,
      changedByName: req.appUser!.fullName,
      notes: 'Complaint registered successfully.',
    });

    if (d.attachments && d.attachments.length > 0) {
      await db.insert(complaintAttachments).values(
        d.attachments.map((att) => ({
          complaintId: created.id,
          attachmentType: 'COMPLAINT',
          fileName: att.fileName,
          mimeType: att.mimeType,
          dataUrl: att.dataUrl,
          uploadedByName: req.appUser!.fullName,
        }))
      );
    }

    await createNotification({
      recipientRole: 'CUSTOMER',
      recipientCustomerId: targetCustomerId,
      eventType: 'COMPLAINT_CREATED',
      title: `Booking Confirmed — ${complaintNumber}`,
      message: `Your AC service request for ${d.preferredDate} (${d.preferredTime}) has been created.`,
      complaintId: created.id,
    });

    await createNotification({
      recipientRole: 'ADMIN',
      eventType: 'NEW_COMPLAINT',
      title: `New Complaint: ${complaintNumber}`,
      message: `New service request booked by ${req.appUser!.fullName} (${d.preferredDate}).`,
      complaintId: created.id,
    });

    await logAudit({
      userId: req.appUser!.id,
      username: req.appUser!.fullName,
      action: 'CREATE_COMPLAINT',
      module: 'COMPLAINTS',
      recordId: complaintNumber,
      newValue: { serviceTypeId: d.serviceTypeId, totalAmount: pricing.customerCharge },
    });

    let assignmentResult = null;
    if (d.autoAssign) {
      assignmentResult = await runAutoAssignment(created.id, 'Auto Assignment Engine', req.appUser!.id);
    }

    const [fresh] = await db.select().from(complaints).where(eq(complaints.id, created.id)).limit(1);
    res.status(201).json({ complaint: fresh, assignment: assignmentResult });
  } catch (err) {
    console.error('Create complaint error:', err);
    res.status(500).json({ error: 'Failed to create complaint.' });
  }
});

// Manual or Auto Assignment
router.post('/:id/assign', requireAuth, requirePermission('COMPLAINTS', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid complaint ID.' });
    return;
  }
  const schema = z.object({
    mode: z.enum(['AUTO', 'MANUAL']).default('MANUAL'),
    technicianId: z.number().int().positive().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assignment request.' });
    return;
  }
  const { mode, technicianId } = parsed.data;

  if (mode === 'AUTO') {
    const result = await runAutoAssignment(id, req.appUser!.fullName, req.appUser!.id);
    res.json(result);
    return;
  }

  if (!technicianId) {
    res.status(400).json({ error: 'Please select a technician for manual assignment.' });
    return;
  }

  const [cmp] = await db.select().from(complaints).where(eq(complaints.id, id)).limit(1);
  const [tech] = await db.select().from(technicians).where(eq(technicians.id, technicianId)).limit(1);
  if (!cmp || !tech) {
    res.status(404).json({ error: 'Complaint or technician not found.' });
    return;
  }
  if (['COMPLETED', 'CANCELLED', 'REJECTED'].includes(cmp.status)) {
    res.status(400).json({ error: 'Cannot assign a technician to a closed complaint.' });
    return;
  }
  if (!tech.isActive || tech.status === 'SUSPENDED') {
    res.status(400).json({ error: 'Selected technician is inactive or suspended.' });
    return;
  }

  const pricing = await calculatePricingSnapshot({
    serviceTypeId: cmp.serviceTypeId,
    serviceAreaId: cmp.serviceAreaId,
    technicianId: tech.id,
  });
  const total = Number(cmp.baseCharge) + Number(cmp.additionalCharges) + Number(cmp.partsCharge);

  await db.transaction(async (tx) => {
    await tx
      .update(technicianAssignments)
      .set({ status: 'SUPERSEDED' })
      .where(and(eq(technicianAssignments.complaintId, id), eq(technicianAssignments.status, 'PENDING')));

    await tx.insert(technicianAssignments).values({
      complaintId: id,
      technicianId: tech.id,
      assignmentType: 'MANUAL',
      score: '100.00',
      status: 'PENDING',
      assignedByUserId: req.appUser!.id,
    });

    await tx
      .update(complaints)
      .set({
        assignedTechnicianId: tech.id,
        status: 'TECHNICIAN_ASSIGNED',
        technicianAmount: pricing.technicianAmount.toFixed(2),
        platformAmount: Math.max(0, total - pricing.technicianAmount).toFixed(2),
        updatedAt: new Date(),
      })
      .where(eq(complaints.id, id));

    await tx.insert(complaintStatusHistory).values({
      complaintId: id,
      fromStatus: cmp.status,
      toStatus: 'TECHNICIAN_ASSIGNED',
      changedByUserId: req.appUser!.id,
      changedByName: req.appUser!.fullName,
      notes: `Manually assigned to ${tech.fullName}`,
    });
  });

  await createNotification({
    recipientRole: 'TECHNICIAN',
    recipientTechnicianId: tech.id,
    eventType: 'COMPLAINT_ASSIGNMENT',
    title: `Assigned Job: ${cmp.complaintNumber}`,
    message: `You have been assigned to ${cmp.complaintNumber} by ${req.appUser!.fullName}.`,
    complaintId: id,
  });

  await logAudit({
    userId: req.appUser!.id,
    username: req.appUser!.fullName,
    action: 'MANUAL_ASSIGN',
    module: 'COMPLAINTS',
    recordId: cmp.complaintNumber,
    newValue: { technicianId: tech.id, technicianName: tech.fullName },
  });

  res.json({ assigned: true, technician: tech });
});

// Technician accepts or rejects request
router.post('/:id/respond', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid complaint ID.' });
    return;
  }
  const schema = z.object({
    decision: z.enum(['ACCEPT', 'REJECT']),
    reason: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Decision must be ACCEPT or REJECT.' });
    return;
  }
  const { decision, reason } = parsed.data;

  const [cmp] = await db.select().from(complaints).where(eq(complaints.id, id)).limit(1);
  if (!cmp || !cmp.assignedTechnicianId) {
    res.status(404).json({ error: 'Assigned complaint not found.' });
    return;
  }

  const isAdmin = hasPermission(req.appUser!, 'COMPLAINTS', 'EDIT') || req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && req.appUser!.technicianId !== cmp.assignedTechnicianId) {
    res.status(403).json({ error: 'Forbidden: Only the assigned technician can respond.' });
    return;
  }

  if (cmp.status !== 'TECHNICIAN_ASSIGNED') {
    res.status(400).json({ error: `Cannot respond to a complaint in ${cmp.status} state.` });
    return;
  }

  const [tech] = await db.select().from(technicians).where(eq(technicians.id, cmp.assignedTechnicianId)).limit(1);

  if (decision === 'ACCEPT') {
    await db.transaction(async (tx) => {
      await tx
        .update(technicianAssignments)
        .set({ status: 'ACCEPTED', respondedAt: new Date() })
        .where(
          and(
            eq(technicianAssignments.complaintId, id),
            eq(technicianAssignments.technicianId, cmp.assignedTechnicianId!),
            eq(technicianAssignments.status, 'PENDING')
          )
        );

      await tx
        .update(complaints)
        .set({ status: 'TECHNICIAN_ACCEPTED', updatedAt: new Date() })
        .where(eq(complaints.id, id));

      await tx
        .update(technicians)
        .set({ acceptedCount: sql`${technicians.acceptedCount} + 1`, status: 'BUSY' })
        .where(eq(technicians.id, cmp.assignedTechnicianId!));

      await tx.insert(complaintStatusHistory).values({
        complaintId: id,
        fromStatus: cmp.status,
        toStatus: 'TECHNICIAN_ACCEPTED',
        changedByUserId: req.appUser!.id,
        changedByName: tech?.fullName ?? req.appUser!.fullName,
        notes: 'Technician accepted the service request.',
      });
    });

    await createNotification({
      recipientRole: 'CUSTOMER',
      recipientCustomerId: cmp.customerId,
      eventType: 'TECHNICIAN_ACCEPTED',
      title: `Technician Accepted — ${cmp.complaintNumber}`,
      message: `${tech?.fullName ?? 'Your technician'} accepted your booking and will arrive as scheduled.`,
      complaintId: id,
    });

    res.json({ status: 'TECHNICIAN_ACCEPTED' });
    return;
  }

  // REJECT -> log rejection and auto-reassign to next eligible technician
  await db.transaction(async (tx) => {
    await tx
      .update(technicianAssignments)
      .set({ status: 'REJECTED', respondedAt: new Date(), rejectionReason: reason || 'Unavailable' })
      .where(
        and(
          eq(technicianAssignments.complaintId, id),
          eq(technicianAssignments.technicianId, cmp.assignedTechnicianId!),
          eq(technicianAssignments.status, 'PENDING')
        )
      );

    await tx
      .update(complaints)
      .set({ assignedTechnicianId: null, status: 'PENDING_ASSIGNMENT', updatedAt: new Date() })
      .where(eq(complaints.id, id));

    await tx
      .update(technicians)
      .set({ rejectedCount: sql`${technicians.rejectedCount} + 1` })
      .where(eq(technicians.id, cmp.assignedTechnicianId!));

    await tx.insert(complaintStatusHistory).values({
      complaintId: id,
      fromStatus: cmp.status,
      toStatus: 'PENDING_ASSIGNMENT',
      changedByUserId: req.appUser!.id,
      changedByName: tech?.fullName ?? req.appUser!.fullName,
      notes: `Rejected by ${tech?.fullName ?? 'technician'}: ${reason || 'Unavailable'}. Triggering reassignment.`,
    });
  });

  await createNotification({
    recipientRole: 'ADMIN',
    eventType: 'TECHNICIAN_REJECTION',
    title: `Technician Rejected ${cmp.complaintNumber}`,
    message: `${tech?.fullName ?? 'Technician'} rejected the job (${reason || 'Unavailable'}). Attempting auto-reassignment.`,
    complaintId: id,
  });

  const reassign = await runAutoAssignment(id, 'Auto Reassignment Engine', req.appUser!.id);
  res.json({ status: 'REJECTED_REASSIGNING', reassign });
});

// Status transitions
router.post('/:id/status', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    status: z.enum([
      'TECHNICIAN_ON_THE_WAY',
      'TECHNICIAN_ARRIVED',
      'WORK_STARTED',
      'WORK_COMPLETED',
      'PAYMENT_PENDING',
      'COMPLETED',
    ]),
    notes: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status transition.' });
    return;
  }

  const [cmp] = await db.select().from(complaints).where(eq(complaints.id, id)).limit(1);
  if (!cmp) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }

  const isAdmin = hasPermission(req.appUser!, 'COMPLAINTS', 'EDIT') || req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && req.appUser!.technicianId !== cmp.assignedTechnicianId) {
    res.status(403).json({ error: 'Forbidden: Only assigned technician or admin can update status.' });
    return;
  }

  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid complaint ID.' });
    return;
  }

  const nextStatus = parsed.data.status;
  if (['COMPLETED', 'CANCELLED', 'REJECTED'].includes(cmp.status)) {
    res.status(400).json({ error: 'Cannot change status of a closed complaint.' });
    return;
  }

  const ALLOWED_NEXT: Record<string, string[]> = {
    TECHNICIAN_ACCEPTED: ['TECHNICIAN_ON_THE_WAY'],
    TECHNICIAN_ON_THE_WAY: ['TECHNICIAN_ARRIVED'],
    TECHNICIAN_ARRIVED: ['WORK_STARTED'],
    WORK_STARTED: ['WORK_COMPLETED'],
    WORK_COMPLETED: ['PAYMENT_PENDING', 'COMPLETED'],
    PAYMENT_PENDING: ['COMPLETED'],
  };
  if (!isAdmin) {
    const allowed = ALLOWED_NEXT[cmp.status] ?? [];
    if (!allowed.includes(nextStatus)) {
      res.status(400).json({ error: `Invalid transition from ${cmp.status} to ${nextStatus}.` });
      return;
    }
  }

  await db.transaction(async (tx) => {
    await tx
      .update(complaints)
      .set({
        status: nextStatus,
        completedAt: nextStatus === 'COMPLETED' ? new Date() : cmp.completedAt,
        updatedAt: new Date(),
      })
      .where(eq(complaints.id, id));

    await tx.insert(complaintStatusHistory).values({
      complaintId: id,
      fromStatus: cmp.status,
      toStatus: nextStatus,
      changedByUserId: req.appUser!.id,
      changedByName: req.appUser!.fullName,
      notes: parsed.data.notes ?? `Status updated to ${nextStatus.replace(/_/g, ' ')}`,
    });

    if ((nextStatus === 'WORK_COMPLETED' || nextStatus === 'COMPLETED') && cmp.assignedTechnicianId) {
      const remaining = await tx
        .select({ id: complaints.id })
        .from(complaints)
        .where(
          and(
            eq(complaints.assignedTechnicianId, cmp.assignedTechnicianId),
            inArray(complaints.status, ACTIVE_JOB_STATUSES),
            sql`${complaints.id} <> ${id}`
          )
        )
        .limit(1);
      if (remaining.length === 0) {
        await tx
          .update(technicians)
          .set({ status: 'AVAILABLE' })
          .where(eq(technicians.id, cmp.assignedTechnicianId));
      }
    }
  });

  await createNotification({
    recipientRole: 'CUSTOMER',
    recipientCustomerId: cmp.customerId,
    eventType: nextStatus,
    title: `${cmp.complaintNumber} — ${nextStatus.replace(/_/g, ' ')}`,
    message: parsed.data.notes || `Your service status is now ${nextStatus.replace(/_/g, ' ')}.`,
    complaintId: id,
  });

  await logAudit({
    userId: req.appUser!.id,
    username: req.appUser!.fullName,
    action: 'UPDATE_STATUS',
    module: 'COMPLAINTS',
    recordId: cmp.complaintNumber,
    oldValue: { status: cmp.status },
    newValue: { status: nextStatus },
  });

  res.json({ status: nextStatus });
});

// Save Work Details & Spare Parts Used
router.post('/:id/work-details', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    diagnosis: z.string().min(2).max(1000),
    workPerformed: z.string().min(2).max(1500),
    serviceRemarks: z.string().max(600).optional(),
    additionalCharges: z.number().min(0).max(50000).default(0),
    additionalChargeReason: z.string().max(300).optional(),
    parts: z
      .array(
        z.object({
          sparePartId: z.number().int(),
          quantity: z.number().int().min(1).max(20),
        })
      )
      .default([]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid work details payload.', details: parsed.error.issues });
    return;
  }

  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid complaint ID.' });
    return;
  }

  const [cmp] = await db.select().from(complaints).where(eq(complaints.id, id)).limit(1);
  if (!cmp) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }

  const isAdmin = hasPermission(req.appUser!, 'COMPLAINTS', 'EDIT') || req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && req.appUser!.technicianId !== cmp.assignedTechnicianId) {
    res.status(403).json({ error: 'Forbidden: Only the assigned technician or admin can update work details.' });
    return;
  }

  if (['COMPLETED', 'CANCELLED', 'REJECTED'].includes(cmp.status)) {
    res.status(400).json({ error: 'Cannot edit work details for a closed complaint.' });
    return;
  }

  const d = parsed.data;
  let partsTotal = 0;

  await db.transaction(async (tx) => {
    await tx
      .insert(complaintWorkDetails)
      .values({
        complaintId: id,
        technicianId: cmp.assignedTechnicianId,
        diagnosis: d.diagnosis,
        workPerformed: d.workPerformed,
        serviceRemarks: d.serviceRemarks ?? '',
        additionalCharges: d.additionalCharges.toFixed(2),
        additionalChargeReason: d.additionalChargeReason ?? '',
        startedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: complaintWorkDetails.complaintId,
        set: {
          diagnosis: d.diagnosis,
          workPerformed: d.workPerformed,
          serviceRemarks: d.serviceRemarks ?? '',
          additionalCharges: d.additionalCharges.toFixed(2),
          additionalChargeReason: d.additionalChargeReason ?? '',
          updatedAt: new Date(),
        },
      });

    // Replace parts list with verified server-side master prices
    await tx.delete(complaintParts).where(eq(complaintParts.complaintId, id));
    for (const p of d.parts) {
      const [partRow] = await tx.select().from(spareParts).where(eq(spareParts.id, p.sparePartId)).limit(1);
      if (!partRow) continue;
      const lineTotal = Number(partRow.unitPrice) * p.quantity;
      partsTotal += lineTotal;
      await tx.insert(complaintParts).values({
        complaintId: id,
        sparePartId: partRow.id,
        partName: partRow.name,
        quantity: p.quantity,
        unitPrice: partRow.unitPrice,
        totalPrice: lineTotal.toFixed(2),
      });
    }

    const newTotal = Number(cmp.baseCharge) + d.additionalCharges + partsTotal;
    const newPlatform = Math.max(0, newTotal - Number(cmp.technicianAmount));

    await tx
      .update(complaints)
      .set({
        additionalCharges: d.additionalCharges.toFixed(2),
        partsCharge: partsTotal.toFixed(2),
        totalAmount: newTotal.toFixed(2),
        platformAmount: newPlatform.toFixed(2),
        updatedAt: new Date(),
      })
      .where(eq(complaints.id, id));
  });

  res.json({ saved: true, partsTotal });
});

// Upload before/after/complaint photo attachments
router.post('/:id/attachments', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid complaint ID.' });
    return;
  }
  const schema = z.object({
    attachmentType: z.enum(['COMPLAINT', 'BEFORE', 'AFTER', 'DOCUMENT']),
    fileName: z.string().min(1).max(120),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    dataUrl: z.string().max(2_500_000).refine((u) => u.startsWith('data:image/'), 'Only image data URLs accepted'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid photo upload.' });
    return;
  }

  const [cmp] = await db.select().from(complaints).where(eq(complaints.id, id)).limit(1);
  if (!cmp) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  const isAdmin = hasPermission(req.appUser!, 'COMPLAINTS', 'EDIT') || req.appUser!.roleCode === 'SUPER_ADMIN';
  const isOwner = req.appUser!.customerId !== null && cmp.customerId === req.appUser!.customerId;
  const isAssignedTech = req.appUser!.technicianId !== null && cmp.assignedTechnicianId === req.appUser!.technicianId;
  if (!isAdmin && !isOwner && !isAssignedTech) {
    res.status(403).json({ error: 'Forbidden: You cannot upload attachments to this complaint.' });
    return;
  }

  const [att] = await db
    .insert(complaintAttachments)
    .values({
      complaintId: id,
      attachmentType: parsed.data.attachmentType,
      fileName: parsed.data.fileName,
      mimeType: parsed.data.mimeType,
      dataUrl: parsed.data.dataUrl,
      uploadedByName: req.appUser!.fullName,
    })
    .returning();

  res.status(201).json({ attachment: att });
});

// Customer confirms service completion
router.post('/:id/confirm', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid complaint ID.' });
    return;
  }
  const [cmp] = await db.select().from(complaints).where(eq(complaints.id, id)).limit(1);
  if (!cmp) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  const isAdmin = hasPermission(req.appUser!, 'COMPLAINTS', 'EDIT') || req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && cmp.customerId !== req.appUser!.customerId) {
    res.status(403).json({ error: 'Forbidden: Only the complaint owner can confirm completion.' });
    return;
  }
  if (!['WORK_COMPLETED', 'PAYMENT_PENDING'].includes(cmp.status)) {
    res.status(400).json({ error: 'Work must be marked completed before confirmation.' });
    return;
  }

  const nextStatus = cmp.paymentStatus === 'VERIFIED' || cmp.paymentStatus === 'PAID' ? 'COMPLETED' : 'PAYMENT_PENDING';

  await db.transaction(async (tx) => {
    await tx
      .update(complaints)
      .set({
        customerConfirmed: true,
        status: nextStatus,
        completedAt: nextStatus === 'COMPLETED' ? new Date() : cmp.completedAt,
        updatedAt: new Date(),
      })
      .where(eq(complaints.id, id));

    await tx.insert(complaintStatusHistory).values({
      complaintId: id,
      fromStatus: cmp.status,
      toStatus: nextStatus,
      changedByUserId: req.appUser!.id,
      changedByName: req.appUser!.fullName,
      notes: 'Customer confirmed work completion.',
    });
  });

  res.json({ confirmed: true, status: nextStatus });
});

// Cancel complaint
router.post('/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid complaint ID.' });
    return;
  }
  const schema = z.object({ reason: z.string().min(2).max(400).optional() });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Cancellation reason is too long.' });
    return;
  }
  const [cmp] = await db.select().from(complaints).where(eq(complaints.id, id)).limit(1);
  if (!cmp) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  const isAdmin = hasPermission(req.appUser!, 'COMPLAINTS', 'EDIT') || req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && cmp.customerId !== req.appUser!.customerId) {
    res.status(403).json({ error: 'Forbidden: Only the complaint owner or admin can cancel.' });
    return;
  }
  if (['COMPLETED', 'CANCELLED', 'WORK_COMPLETED'].includes(cmp.status)) {
    res.status(400).json({ error: 'Cannot cancel a completed or already cancelled complaint.' });
    return;
  }

  const reason = parsed.data.reason || 'Cancelled by user';
  await db.transaction(async (tx) => {
    await tx
      .update(complaints)
      .set({ status: 'CANCELLED', cancellationReason: reason, updatedAt: new Date() })
      .where(eq(complaints.id, id));
    await tx.insert(complaintStatusHistory).values({
      complaintId: id,
      fromStatus: cmp.status,
      toStatus: 'CANCELLED',
      changedByUserId: req.appUser!.id,
      changedByName: req.appUser!.fullName,
      notes: `Cancelled: ${reason}`,
    });
    if (cmp.assignedTechnicianId) {
      const remaining = await tx
        .select({ id: complaints.id })
        .from(complaints)
        .where(
          and(
            eq(complaints.assignedTechnicianId, cmp.assignedTechnicianId),
            inArray(complaints.status, ACTIVE_JOB_STATUSES),
            sql`${complaints.id} <> ${id}`
          )
        )
        .limit(1);
      if (remaining.length === 0) {
        await tx.update(technicians).set({ status: 'AVAILABLE' }).where(eq(technicians.id, cmp.assignedTechnicianId));
      }
    }
  });

  await logAudit({
    userId: req.appUser!.id,
    username: req.appUser!.fullName,
    action: 'CANCEL_COMPLAINT',
    module: 'COMPLAINTS',
    recordId: cmp.complaintNumber,
    newValue: { status: 'CANCELLED', reason },
  });

  res.json({ status: 'CANCELLED' });
});

// Customer feedback & rating (prevents duplicates)
router.post('/:id/feedback', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid complaint ID.' });
    return;
  }
  const schema = z.object({
    rating: z.number().int().min(1).max(5),
    technicianRating: z.number().int().min(1).max(5),
    comments: z.string().max(1000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
    return;
  }

  const [cmp] = await db.select().from(complaints).where(eq(complaints.id, id)).limit(1);
  if (!cmp || !cmp.assignedTechnicianId) {
    res.status(400).json({ error: 'Feedback requires an assigned completed complaint.' });
    return;
  }
  const isAdmin = hasPermission(req.appUser!, 'COMPLAINTS', 'EDIT') || req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && cmp.customerId !== req.appUser!.customerId) {
    res.status(403).json({ error: 'Forbidden: Only the complaint owner can submit feedback.' });
    return;
  }
  if (!['WORK_COMPLETED', 'COMPLETED', 'PAYMENT_PENDING'].includes(cmp.status)) {
    res.status(400).json({ error: 'Feedback can only be submitted after work completion.' });
    return;
  }

  try {
    const [fb] = await db
      .insert(customerFeedback)
      .values({
        complaintId: id,
        customerId: cmp.customerId,
        technicianId: cmp.assignedTechnicianId,
        rating: parsed.data.rating,
        technicianRating: parsed.data.technicianRating,
        comments: parsed.data.comments ?? '',
      })
      .returning();

    // Update technician avg rating atomically
    const allRatings = await db
      .select({ rating: customerFeedback.technicianRating })
      .from(customerFeedback)
      .where(eq(customerFeedback.technicianId, cmp.assignedTechnicianId));

    const avg = allRatings.reduce((acc, r) => acc + r.rating, 0) / Math.max(1, allRatings.length);
    await db
      .update(technicians)
      .set({ avgRating: avg.toFixed(2), totalRatings: allRatings.length })
      .where(eq(technicians.id, cmp.assignedTechnicianId));

    res.status(201).json({ feedback: fb });
  } catch {
    res.status(409).json({ error: 'Feedback has already been submitted for this complaint.' });
  }
});

// Trigger expired technician assignment timeout & escalation sweep
router.post('/process-timeouts', requireAuth, requirePermission('COMPLAINTS', 'EDIT'), async (req: AuthRequest, res) => {
  try {
    const result = await processAssignmentTimeouts(req.appUser!.fullName, req.appUser!.id);
    res.json(result);
  } catch (err) {
    console.error('Process timeouts error:', err);
    res.status(500).json({ error: 'Failed to process assignment timeouts.' });
  }
});

// Structured JSON Tax Invoice / Receipt (for web printing and Flutter PDF generation)
router.get('/:id/invoice', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid complaint ID.' });
      return;
    }

    const [cmp] = await db
      .select({
        id: complaints.id,
        complaintNumber: complaints.complaintNumber,
        customerId: complaints.customerId,
        customerName: customers.fullName,
        customerEmail: customers.email,
        mobile: complaints.mobileSnapshot,
        address: complaints.addressSnapshot,
        serviceTypeName: serviceTypes.name,
        acBrandName: acBrands.name,
        acTypeName: acTypes.name,
        assignedTechnicianId: complaints.assignedTechnicianId,
        technicianName: technicians.fullName,
        baseCharge: complaints.baseCharge,
        additionalCharges: complaints.additionalCharges,
        partsCharge: complaints.partsCharge,
        totalAmount: complaints.totalAmount,
        paymentStatus: complaints.paymentStatus,
        status: complaints.status,
        createdAt: complaints.createdAt,
        completedAt: complaints.completedAt,
      })
      .from(complaints)
      .leftJoin(customers, eq(complaints.customerId, customers.id))
      .leftJoin(serviceTypes, eq(complaints.serviceTypeId, serviceTypes.id))
      .leftJoin(acBrands, eq(complaints.acBrandId, acBrands.id))
      .leftJoin(acTypes, eq(complaints.acTypeId, acTypes.id))
      .leftJoin(technicians, eq(complaints.assignedTechnicianId, technicians.id))
      .where(eq(complaints.id, id))
      .limit(1);

    if (!cmp) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    const isAdmin = hasPermission(req.appUser!, 'COMPLAINTS', 'VIEW') || req.appUser!.roleCode === 'SUPER_ADMIN';
    if (!isAdmin && cmp.customerId !== req.appUser!.customerId && cmp.assignedTechnicianId !== req.appUser!.technicianId) {
      res.status(403).json({ error: 'Forbidden: Cannot access this invoice.' });
      return;
    }

    const [parts, payRows, settingsRows] = await Promise.all([
      db.select().from(complaintParts).where(eq(complaintParts.complaintId, id)),
      db.select().from(payments).where(eq(payments.complaintId, id)).orderBy(desc(payments.createdAt)),
      db.select().from(applicationSettings),
    ]);

    const company: Record<string, string> = {};
    for (const s of settingsRows) {
      if (s.category === 'GENERAL') company[s.key] = s.value;
    }

    res.json({
      invoiceNumber: `INV-${cmp.complaintNumber}`,
      issuedAt: new Date().toISOString(),
      company: {
        name: company.COMPANY_NAME || 'AeroCool AC Services Pvt. Ltd.',
        gstin: company.COMPANY_GSTIN || '',
        phone: company.COMPANY_PHONE || '',
        address: company.COMPANY_ADDRESS || '',
      },
      customer: {
        name: cmp.customerName,
        email: cmp.customerEmail,
        mobile: cmp.mobile,
        address: cmp.address,
      },
      service: {
        complaintNumber: cmp.complaintNumber,
        serviceName: cmp.serviceTypeName,
        unit: `${cmp.acBrandName ?? ''} ${cmp.acTypeName ?? ''}`.trim(),
        technicianName: cmp.technicianName,
        status: cmp.status,
      },
      lineItems: [
        { description: `${cmp.serviceTypeName} (Base Service Charge)`, quantity: 1, unitPrice: Number(cmp.baseCharge), total: Number(cmp.baseCharge) },
        ...parts.map((p) => ({ description: p.partName, quantity: p.quantity, unitPrice: Number(p.unitPrice), total: Number(p.totalPrice) })),
        ...(Number(cmp.additionalCharges) > 0
          ? [{ description: 'Additional Service Charges', quantity: 1, unitPrice: Number(cmp.additionalCharges), total: Number(cmp.additionalCharges) }]
          : []),
      ],
      totals: {
        baseCharge: Number(cmp.baseCharge),
        partsCharge: Number(cmp.partsCharge),
        additionalCharges: Number(cmp.additionalCharges),
        grandTotal: Number(cmp.totalAmount),
        paymentStatus: cmp.paymentStatus,
      },
      payments: payRows,
    });
  } catch (err) {
    console.error('Invoice generation error:', err);
    res.status(500).json({ error: 'Failed to generate invoice.' });
  }
});

export default router;
