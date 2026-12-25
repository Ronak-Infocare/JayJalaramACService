import { Router } from 'express';
import { eq, asc } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  serviceTypes,
  acBrands,
  acTypes,
  spareParts,
  serviceAreas,
  commissionRules,
  penaltyRules,
  applicationSettings,
} from '../../db/schema.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { logAudit } from '../../lib/business.ts';

const router = Router();

// Public catalog (read-only) for customer service booking UI
router.get('/public/catalog', async (_req, res) => {
  try {
    const [services, brands, types, areas, parts, settings] = await Promise.all([
      db.select().from(serviceTypes).where(eq(serviceTypes.isActive, true)).orderBy(asc(serviceTypes.id)),
      db.select().from(acBrands).where(eq(acBrands.isActive, true)).orderBy(asc(acBrands.name)),
      db.select().from(acTypes).where(eq(acTypes.isActive, true)).orderBy(asc(acTypes.id)),
      db.select().from(serviceAreas).where(eq(serviceAreas.isActive, true)).orderBy(asc(serviceAreas.name)),
      db.select().from(spareParts).where(eq(spareParts.isActive, true)).orderBy(asc(spareParts.name)),
      db.select().from(applicationSettings),
    ]);

    const companySettings: Record<string, string> = {};
    for (const s of settings) {
      if (s.category === 'GENERAL' || s.key === 'FREE_CANCELLATION_HOURS' || s.key === 'CANCELLATION_FEE_PERCENT') {
        companySettings[s.key] = s.value;
      }
    }

    res.json({ services, brands, acTypes: types, serviceAreas: areas, spareParts: parts, settings: companySettings });
  } catch (err) {
    console.error('Public catalog error:', err);
    res.status(500).json({ error: 'Failed to load catalog.' });
  }
});

// Service Types CRUD
const serviceSchema = z.object({
  name: z.string().min(2).max(100),
  code: z.string().min(2).max(40).optional(),
  customerCharge: z.number().min(0),
  technicianAmount: z.number().min(0),
  commissionType: z.enum(['FIXED', 'PERCENTAGE']).default('FIXED'),
  commissionValue: z.number().min(0).optional(),
  estimatedMinutes: z.number().int().min(15).max(600).default(60),
  description: z.string().max(500).optional(),
  isActive: z.boolean().default(true),
});

router.get('/service-types', requireAuth, async (_req, res) => {
  const rows = await db.select().from(serviceTypes).orderBy(asc(serviceTypes.id));
  res.json({ serviceTypes: rows });
});

router.post('/service-types', requireAuth, requirePermission('MASTERS', 'ADD'), async (req: AuthRequest, res) => {
  const parsed = serviceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid service details', details: parsed.error.issues });
    return;
  }
  const d = parsed.data;
  const techAmt = Math.min(d.technicianAmount, d.customerCharge);
  const platformAmt = Math.round((d.customerCharge - techAmt) * 100) / 100;
  const code = (d.code || d.name).toUpperCase().replace(/[^A-Z0-9]+/g, '_');

  try {
    const [row] = await db
      .insert(serviceTypes)
      .values({
        name: d.name,
        code,
        customerCharge: d.customerCharge.toFixed(2),
        technicianAmount: techAmt.toFixed(2),
        platformAmount: platformAmt.toFixed(2),
        commissionType: d.commissionType,
        commissionValue: (d.commissionValue ?? techAmt).toFixed(2),
        estimatedMinutes: d.estimatedMinutes,
        description: d.description ?? '',
        isActive: d.isActive,
      })
      .returning();

    await logAudit({
      userId: req.appUser?.id,
      username: req.appUser?.fullName ?? 'Admin',
      action: 'CREATE_SERVICE_TYPE',
      module: 'MASTERS',
      recordId: row.id,
      newValue: row,
    });
    res.status(201).json({ serviceType: row });
  } catch (err) {
    console.error('Create service type failed:', err);
    res.status(409).json({ error: 'Service type name or code already exists.' });
  }
});

router.put('/service-types/:id', requireAuth, requirePermission('MASTERS', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = serviceSchema.partial().safeParse(req.body);
  if (!parsed.success || !Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid update payload' });
    return;
  }

  const [existing] = await db.select().from(serviceTypes).where(eq(serviceTypes.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: 'Service type not found' });
    return;
  }

  const customerCharge = parsed.data.customerCharge ?? Number(existing.customerCharge);
  const techAmt = Math.min(parsed.data.technicianAmount ?? Number(existing.technicianAmount), customerCharge);
  const platformAmt = Math.round((customerCharge - techAmt) * 100) / 100;

  const [updated] = await db
    .update(serviceTypes)
    .set({
      name: parsed.data.name ?? existing.name,
      customerCharge: customerCharge.toFixed(2),
      technicianAmount: techAmt.toFixed(2),
      platformAmount: platformAmt.toFixed(2),
      commissionType: parsed.data.commissionType ?? existing.commissionType,
      commissionValue: (parsed.data.commissionValue ?? techAmt).toFixed(2),
      estimatedMinutes: parsed.data.estimatedMinutes ?? existing.estimatedMinutes,
      description: parsed.data.description ?? existing.description,
      isActive: parsed.data.isActive ?? existing.isActive,
      updatedAt: new Date(),
    })
    .where(eq(serviceTypes.id, id))
    .returning();

  await logAudit({
    userId: req.appUser?.id,
    username: req.appUser?.fullName ?? 'Admin',
    action: 'UPDATE_SERVICE_TYPE',
    module: 'MASTERS',
    recordId: id,
    oldValue: existing,
    newValue: updated,
  });

  res.json({ serviceType: updated });
});

router.delete('/service-types/:id', requireAuth, requirePermission('MASTERS', 'DELETE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid service type ID' });
    return;
  }
  const [updated] = await db
    .update(serviceTypes)
    .set({ isActive: false, updatedAt: new Date() })
    .where(eq(serviceTypes.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: 'Service type not found' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'DEACTIVATE_SERVICE_TYPE', module: 'MASTERS', recordId: id, newValue: { isActive: false } });
  res.json({ serviceType: updated });
});

// AC Brands
router.get('/ac-brands', requireAuth, async (_req, res) => {
  res.json({ brands: await db.select().from(acBrands).orderBy(asc(acBrands.name)) });
});

router.post('/ac-brands', requireAuth, requirePermission('MASTERS', 'ADD'), async (req: AuthRequest, res) => {
  const schema = z.object({ name: z.string().min(2).max(80), country: z.string().max(80).optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Brand name is required' });
    return;
  }
  try {
    const [row] = await db
      .insert(acBrands)
      .values({ name: parsed.data.name.trim(), country: parsed.data.country ?? '' })
      .returning();
    await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'CREATE_BRAND', module: 'MASTERS', recordId: row.id, newValue: row });
    res.status(201).json({ brand: row });
  } catch {
    res.status(409).json({ error: 'Brand already exists' });
  }
});

router.put('/ac-brands/:id', requireAuth, requirePermission('MASTERS', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({ name: z.string().min(2).max(80).optional(), country: z.string().max(80).optional(), isActive: z.boolean().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid brand update payload' });
    return;
  }
  const [updated] = await db.update(acBrands).set(parsed.data).where(eq(acBrands.id, id)).returning();
  if (!updated) {
    res.status(404).json({ error: 'Brand not found' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'UPDATE_BRAND', module: 'MASTERS', recordId: id, newValue: updated });
  res.json({ brand: updated });
});

router.delete('/ac-brands/:id', requireAuth, requirePermission('MASTERS', 'DELETE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid brand ID' });
    return;
  }
  try {
    const [deleted] = await db.delete(acBrands).where(eq(acBrands.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Brand not found' });
      return;
    }
    await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'DELETE_BRAND', module: 'MASTERS', recordId: id });
    res.json({ deleted: true });
  } catch {
    await db.update(acBrands).set({ isActive: false }).where(eq(acBrands.id, id));
    res.json({ deactivated: true });
  }
});

// AC Types
router.get('/ac-types', requireAuth, async (_req, res) => {
  res.json({ acTypes: await db.select().from(acTypes).orderBy(asc(acTypes.id)) });
});

router.post('/ac-types', requireAuth, requirePermission('MASTERS', 'ADD'), async (req: AuthRequest, res) => {
  const schema = z.object({ name: z.string().min(2).max(80), description: z.string().max(300).optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'AC type name is required' });
    return;
  }
  try {
    const [row] = await db
      .insert(acTypes)
      .values({ name: parsed.data.name.trim(), description: parsed.data.description ?? '' })
      .returning();
    await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'CREATE_AC_TYPE', module: 'MASTERS', recordId: row.id, newValue: row });
    res.status(201).json({ acType: row });
  } catch {
    res.status(409).json({ error: 'AC type already exists' });
  }
});

router.put('/ac-types/:id', requireAuth, requirePermission('MASTERS', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({ name: z.string().min(2).max(80).optional(), description: z.string().max(300).optional(), isActive: z.boolean().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid AC type update payload' });
    return;
  }
  const [updated] = await db.update(acTypes).set(parsed.data).where(eq(acTypes.id, id)).returning();
  if (!updated) {
    res.status(404).json({ error: 'AC type not found' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'UPDATE_AC_TYPE', module: 'MASTERS', recordId: id, newValue: updated });
  res.json({ acType: updated });
});

router.delete('/ac-types/:id', requireAuth, requirePermission('MASTERS', 'DELETE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid AC type ID' });
    return;
  }
  try {
    const [deleted] = await db.delete(acTypes).where(eq(acTypes.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'AC type not found' });
      return;
    }
    await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'DELETE_AC_TYPE', module: 'MASTERS', recordId: id });
    res.json({ deleted: true });
  } catch {
    await db.update(acTypes).set({ isActive: false }).where(eq(acTypes.id, id));
    res.json({ deactivated: true });
  }
});

// Service Areas
router.get('/service-areas', requireAuth, async (_req, res) => {
  res.json({ serviceAreas: await db.select().from(serviceAreas).orderBy(asc(serviceAreas.name)) });
});

router.post('/service-areas', requireAuth, requirePermission('MASTERS', 'ADD'), async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(120),
    city: z.string().min(2).max(80),
    state: z.string().default('Gujarat'),
    pincodePrefix: z.string().max(12).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid area name and city required' });
    return;
  }
  try {
    const [row] = await db
      .insert(serviceAreas)
      .values({
        name: parsed.data.name,
        city: parsed.data.city,
        state: parsed.data.state,
        pincodePrefix: parsed.data.pincodePrefix ?? '',
      })
      .returning();
    await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'CREATE_SERVICE_AREA', module: 'MASTERS', recordId: row.id, newValue: row });
    res.status(201).json({ serviceArea: row });
  } catch {
    res.status(409).json({ error: 'Service area already exists' });
  }
});

router.put('/service-areas/:id', requireAuth, requirePermission('MASTERS', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    name: z.string().min(2).max(120).optional(),
    city: z.string().min(2).max(80).optional(),
    state: z.string().max(80).optional(),
    pincodePrefix: z.string().max(12).optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid service area update payload' });
    return;
  }
  const [updated] = await db.update(serviceAreas).set(parsed.data).where(eq(serviceAreas.id, id)).returning();
  if (!updated) {
    res.status(404).json({ error: 'Service area not found' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'UPDATE_SERVICE_AREA', module: 'MASTERS', recordId: id, newValue: updated });
  res.json({ serviceArea: updated });
});

router.delete('/service-areas/:id', requireAuth, requirePermission('MASTERS', 'DELETE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid service area ID' });
    return;
  }
  try {
    const [deleted] = await db.delete(serviceAreas).where(eq(serviceAreas.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Service area not found' });
      return;
    }
    await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'DELETE_SERVICE_AREA', module: 'MASTERS', recordId: id });
    res.json({ deleted: true });
  } catch {
    await db.update(serviceAreas).set({ isActive: false }).where(eq(serviceAreas.id, id));
    res.json({ deactivated: true });
  }
});

// Spare Parts
router.get('/spare-parts', requireAuth, async (_req, res) => {
  res.json({ spareParts: await db.select().from(spareParts).orderBy(asc(spareParts.name)) });
});

router.post('/spare-parts', requireAuth, requirePermission('MASTERS', 'ADD'), async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(120),
    sku: z.string().min(2).max(40),
    category: z.string().default('General'),
    unitPrice: z.number().min(0),
    stockQty: z.number().int().min(0).default(0),
    unit: z.string().default('pcs'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid spare part details' });
    return;
  }
  try {
    const [row] = await db
      .insert(spareParts)
      .values({
        name: parsed.data.name,
        sku: parsed.data.sku.toUpperCase(),
        category: parsed.data.category,
        unitPrice: parsed.data.unitPrice.toFixed(2),
        stockQty: parsed.data.stockQty,
        unit: parsed.data.unit,
      })
      .returning();
    await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'CREATE_SPARE_PART', module: 'MASTERS', recordId: row.sku, newValue: row });
    res.status(201).json({ sparePart: row });
  } catch {
    res.status(409).json({ error: 'SKU already exists' });
  }
});

router.put('/spare-parts/:id', requireAuth, requirePermission('MASTERS', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    name: z.string().min(2).max(120).optional(),
    sku: z.string().min(2).max(40).optional(),
    category: z.string().max(80).optional(),
    unitPrice: z.number().min(0).optional(),
    stockQty: z.number().int().min(0).optional(),
    unit: z.string().max(20).optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid spare part update payload' });
    return;
  }
  const updateData: Partial<typeof spareParts.$inferInsert> = {};
  if (parsed.data.name !== undefined) updateData.name = parsed.data.name;
  if (parsed.data.sku !== undefined) updateData.sku = parsed.data.sku.toUpperCase();
  if (parsed.data.category !== undefined) updateData.category = parsed.data.category;
  if (parsed.data.unitPrice !== undefined) updateData.unitPrice = parsed.data.unitPrice.toFixed(2);
  if (parsed.data.stockQty !== undefined) updateData.stockQty = parsed.data.stockQty;
  if (parsed.data.unit !== undefined) updateData.unit = parsed.data.unit;
  if (parsed.data.isActive !== undefined) updateData.isActive = parsed.data.isActive;

  const [updated] = await db.update(spareParts).set(updateData).where(eq(spareParts.id, id)).returning();
  if (!updated) {
    res.status(404).json({ error: 'Spare part not found' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'UPDATE_SPARE_PART', module: 'MASTERS', recordId: updated.sku, newValue: updated });
  res.json({ sparePart: updated });
});

router.delete('/spare-parts/:id', requireAuth, requirePermission('MASTERS', 'DELETE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid spare part ID' });
    return;
  }
  try {
    const [deleted] = await db.delete(spareParts).where(eq(spareParts.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Spare part not found' });
      return;
    }
    await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'DELETE_SPARE_PART', module: 'MASTERS', recordId: id });
    res.json({ deleted: true });
  } catch {
    await db.update(spareParts).set({ isActive: false }).where(eq(spareParts.id, id));
    res.json({ deactivated: true });
  }
});

// Commission Rules
router.get('/commission-rules', requireAuth, async (_req, res) => {
  res.json({ rules: await db.select().from(commissionRules).orderBy(asc(commissionRules.id)) });
});

router.post('/commission-rules', requireAuth, requirePermission('MASTERS', 'ADD'), async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(120),
    scope: z.enum(['SERVICE', 'TECHNICIAN', 'AREA']),
    serviceTypeId: z.number().int().nullable().optional(),
    technicianId: z.number().int().nullable().optional(),
    serviceAreaId: z.number().int().nullable().optional(),
    calcType: z.enum(['FIXED', 'PERCENTAGE']),
    technicianValue: z.number().min(0),
    priority: z.number().int().min(1).max(100).default(10),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid commission rule' });
    return;
  }
  const [row] = await db
    .insert(commissionRules)
    .values({
      name: parsed.data.name,
      scope: parsed.data.scope,
      serviceTypeId: parsed.data.serviceTypeId ?? null,
      technicianId: parsed.data.technicianId ?? null,
      serviceAreaId: parsed.data.serviceAreaId ?? null,
      calcType: parsed.data.calcType,
      technicianValue: parsed.data.technicianValue.toFixed(2),
      priority: parsed.data.priority,
    })
    .returning();
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'CREATE_COMMISSION_RULE', module: 'MASTERS', recordId: row.id, newValue: row });
  res.status(201).json({ rule: row });
});

router.put('/commission-rules/:id', requireAuth, requirePermission('MASTERS', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    name: z.string().min(2).max(120).optional(),
    scope: z.enum(['SERVICE', 'TECHNICIAN', 'AREA']).optional(),
    calcType: z.enum(['FIXED', 'PERCENTAGE']).optional(),
    technicianValue: z.number().min(0).optional(),
    priority: z.number().int().min(1).max(100).optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid commission rule update payload' });
    return;
  }
  const updateData: Partial<typeof commissionRules.$inferInsert> = {};
  if (parsed.data.name !== undefined) updateData.name = parsed.data.name;
  if (parsed.data.scope !== undefined) updateData.scope = parsed.data.scope;
  if (parsed.data.calcType !== undefined) updateData.calcType = parsed.data.calcType;
  if (parsed.data.technicianValue !== undefined) updateData.technicianValue = parsed.data.technicianValue.toFixed(2);
  if (parsed.data.priority !== undefined) updateData.priority = parsed.data.priority;
  if (parsed.data.isActive !== undefined) updateData.isActive = parsed.data.isActive;

  const [updated] = await db.update(commissionRules).set(updateData).where(eq(commissionRules.id, id)).returning();
  if (!updated) {
    res.status(404).json({ error: 'Commission rule not found' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'UPDATE_COMMISSION_RULE', module: 'MASTERS', recordId: id, newValue: updated });
  res.json({ rule: updated });
});

router.delete('/commission-rules/:id', requireAuth, requirePermission('MASTERS', 'DELETE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid commission rule ID' });
    return;
  }
  const [deleted] = await db.delete(commissionRules).where(eq(commissionRules.id, id)).returning();
  if (!deleted) {
    res.status(404).json({ error: 'Commission rule not found' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'DELETE_COMMISSION_RULE', module: 'MASTERS', recordId: id });
  res.json({ deleted: true });
});

// Penalty Master Rules
router.get('/penalty-rules', requireAuth, async (_req, res) => {
  res.json({ rules: await db.select().from(penaltyRules).orderBy(asc(penaltyRules.id)) });
});

router.post('/penalty-rules', requireAuth, requirePermission('PENALTIES', 'ADD'), async (req: AuthRequest, res) => {
  const schema = z.object({
    code: z.string().min(2).max(30),
    name: z.string().min(2).max(120),
    penaltyType: z.enum(['REJECTION', 'LATE_ARRIVAL', 'CUSTOMER_COMPLAINT', 'CANCELLATION', 'SETTLEMENT_DELAY', 'MANUAL']),
    calcType: z.enum(['FIXED', 'PERCENTAGE']).default('FIXED'),
    amount: z.number().min(0),
    requiresApproval: z.boolean().default(true),
    conditionNotes: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid penalty rule' });
    return;
  }
  try {
    const [row] = await db
      .insert(penaltyRules)
      .values({
        code: parsed.data.code.toUpperCase(),
        name: parsed.data.name,
        penaltyType: parsed.data.penaltyType,
        calcType: parsed.data.calcType,
        amount: parsed.data.amount.toFixed(2),
        requiresApproval: parsed.data.requiresApproval,
        conditionNotes: parsed.data.conditionNotes ?? '',
      })
      .returning();
    await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'CREATE_PENALTY_RULE', module: 'PENALTIES', recordId: row.code, newValue: row });
    res.status(201).json({ rule: row });
  } catch {
    res.status(409).json({ error: 'Penalty rule code already exists' });
  }
});

router.put('/penalty-rules/:id', requireAuth, requirePermission('PENALTIES', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    name: z.string().min(2).max(120).optional(),
    penaltyType: z.enum(['REJECTION', 'LATE_ARRIVAL', 'CUSTOMER_COMPLAINT', 'CANCELLATION', 'SETTLEMENT_DELAY', 'MANUAL']).optional(),
    calcType: z.enum(['FIXED', 'PERCENTAGE']).optional(),
    amount: z.number().min(0).optional(),
    requiresApproval: z.boolean().optional(),
    conditionNotes: z.string().max(400).optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid penalty rule update payload' });
    return;
  }
  const updateData: Partial<typeof penaltyRules.$inferInsert> = {};
  if (parsed.data.name !== undefined) updateData.name = parsed.data.name;
  if (parsed.data.penaltyType !== undefined) updateData.penaltyType = parsed.data.penaltyType;
  if (parsed.data.calcType !== undefined) updateData.calcType = parsed.data.calcType;
  if (parsed.data.amount !== undefined) updateData.amount = parsed.data.amount.toFixed(2);
  if (parsed.data.requiresApproval !== undefined) updateData.requiresApproval = parsed.data.requiresApproval;
  if (parsed.data.conditionNotes !== undefined) updateData.conditionNotes = parsed.data.conditionNotes;
  if (parsed.data.isActive !== undefined) updateData.isActive = parsed.data.isActive;

  const [updated] = await db.update(penaltyRules).set(updateData).where(eq(penaltyRules.id, id)).returning();
  if (!updated) {
    res.status(404).json({ error: 'Penalty rule not found' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'UPDATE_PENALTY_RULE', module: 'PENALTIES', recordId: updated.code, newValue: updated });
  res.json({ rule: updated });
});

router.delete('/penalty-rules/:id', requireAuth, requirePermission('PENALTIES', 'DELETE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid penalty rule ID' });
    return;
  }
  const [deleted] = await db.delete(penaltyRules).where(eq(penaltyRules.id, id)).returning();
  if (!deleted) {
    res.status(404).json({ error: 'Penalty rule not found' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'DELETE_PENALTY_RULE', module: 'PENALTIES', recordId: id });
  res.json({ deleted: true });
});

export default router;
