import { Router } from 'express';
import { eq, desc, asc, inArray, and, or, ilike, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  customers,
  customerAddresses,
  technicians,
  technicianSkills,
  technicianServiceAreas,
  technicianWallets,
  users,
  roles,
  permissions,
  rolePermissions,
  complaints,
  serviceAreas,
} from '../../db/schema.ts';
import { requireAuth, requirePermission, hasPermission, ensureCustomerProfile, type AuthRequest } from '../../middleware/auth.ts';
import { logAudit, ACTIVE_JOB_STATUSES } from '../../lib/business.ts';

const router = Router();

// --- Customers ---
router.get('/customers', requireAuth, requirePermission('CUSTOMERS', 'VIEW'), async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const serviceAreaId = req.query.serviceAreaId ? Number(req.query.serviceAreaId) : null;
  const activeFilter = typeof req.query.active === 'string' ? req.query.active : 'ALL';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const conds = [];
  if (search) {
    conds.push(
      or(
        ilike(customers.fullName, `%${search}%`),
        ilike(customers.mobile, `%${search}%`),
        ilike(customers.customerCode, `%${search}%`),
        ilike(customers.email, `%${search}%`)
      )
    );
  }
  if (serviceAreaId && Number.isFinite(serviceAreaId)) {
    conds.push(eq(customers.serviceAreaId, serviceAreaId));
  }
  if (activeFilter === 'true') conds.push(eq(customers.isActive, true));
  if (activeFilter === 'false') conds.push(eq(customers.isActive, false));
  const whereClause = conds.length > 0 ? and(...conds) : undefined;

  const [rows, totalRes] = await Promise.all([
    db
      .select({
        id: customers.id,
        customerCode: customers.customerCode,
        fullName: customers.fullName,
        mobile: customers.mobile,
        email: customers.email,
        defaultAddress: customers.defaultAddress,
        serviceAreaId: customers.serviceAreaId,
        serviceAreaName: serviceAreas.name,
        isActive: customers.isActive,
        createdAt: customers.createdAt,
      })
      .from(customers)
      .leftJoin(serviceAreas, eq(customers.serviceAreaId, serviceAreas.id))
      .where(whereClause)
      .orderBy(desc(customers.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ count: sql<number>`count(*)::int` }).from(customers).where(whereClause),
  ]);

  res.json({ customers: rows, total: totalRes[0]?.count ?? 0, page, limit });
});

router.post('/customers', requireAuth, requirePermission('CUSTOMERS', 'ADD'), async (req: AuthRequest, res) => {
  const schema = z.object({
    fullName: z.string().min(2).max(120),
    mobile: z.string().min(8).max(20),
    email: z.string().email().or(z.literal('')).optional(),
    defaultAddress: z.string().max(500).optional(),
    serviceAreaId: z.number().int().nullable().optional(),
    city: z.string().max(80).optional(),
    pincode: z.string().max(12).optional(),
    latitude: z.number().finite().min(-90).max(90).nullable().optional(),
    longitude: z.number().finite().min(-180).max(180).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid name and mobile number are required.' });
    return;
  }

  const code = `CUST-${Date.now().toString().slice(-6)}`;
  const [row] = await db
    .insert(customers)
    .values({
      customerCode: code,
      fullName: parsed.data.fullName,
      mobile: parsed.data.mobile,
      email: parsed.data.email ?? '',
      defaultAddress: parsed.data.defaultAddress ?? '',
      serviceAreaId: parsed.data.serviceAreaId ?? null,
    })
    .returning();

  if (parsed.data.defaultAddress) {
    await db.insert(customerAddresses).values({
      customerId: row.id,
      label: 'Primary',
      addressLine: parsed.data.defaultAddress,
      city: parsed.data.city?.trim() || 'Ahmedabad',
      pincode: parsed.data.pincode?.trim() || '380054',
      serviceAreaId: parsed.data.serviceAreaId ?? null,
      latitude: parsed.data.latitude != null ? parsed.data.latitude.toFixed(7) : null,
      longitude: parsed.data.longitude != null ? parsed.data.longitude.toFixed(7) : null,
      isDefault: true,
    });
  }

  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'CREATE_CUSTOMER', module: 'CUSTOMERS', recordId: row.customerCode, newValue: row });
  res.status(201).json({ customer: row });
});

router.delete('/customers/:id', requireAuth, requirePermission('CUSTOMERS', 'DELETE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid customer ID' });
    return;
  }
  const [updated] = await db
    .update(customers)
    .set({ isActive: false, updatedAt: new Date() })
    .where(eq(customers.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'DEACTIVATE_CUSTOMER', module: 'CUSTOMERS', recordId: updated.customerCode, newValue: { isActive: false } });
  res.json({ customer: updated });
});

// My Addresses (Customer portal)
router.get('/my-addresses', requireAuth, async (req: AuthRequest, res) => {
  let customerId = req.appUser!.customerId;
  if (!customerId) {
    customerId = await ensureCustomerProfile(req.appUser!);
    req.appUser!.customerId = customerId;
  }
  if (!customerId) {
    res.json({ addresses: [] });
    return;
  }
  const rows = await db
    .select()
    .from(customerAddresses)
    .where(eq(customerAddresses.customerId, customerId))
    .orderBy(desc(customerAddresses.isDefault), desc(customerAddresses.id));
  res.json({ addresses: rows });
});

router.post('/my-addresses', requireAuth, async (req: AuthRequest, res) => {
  let customerId = req.appUser!.customerId;
  if (!customerId) {
    customerId = await ensureCustomerProfile(req.appUser!);
    req.appUser!.customerId = customerId;
  }
  if (!customerId) {
    res.status(500).json({ error: 'Unable to initialize your customer profile. Please try signing in again.' });
    return;
  }
  const schema = z.object({
    label: z.string().min(2).max(40).default('Home'),
    addressLine: z.string().min(5).max(400),
    landmark: z.string().max(120).optional(),
    city: z.string().min(2).max(80),
    pincode: z.string().min(4).max(12),
    serviceAreaId: z.number().int().nullable().optional(),
    latitude: z.number().finite().min(-90).max(90).nullable().optional(),
    longitude: z.number().finite().min(-180).max(180).nullable().optional(),
    isDefault: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter complete address details.' });
    return;
  }
  if (parsed.data.isDefault) {
    await db
      .update(customerAddresses)
      .set({ isDefault: false })
      .where(eq(customerAddresses.customerId, customerId));
  }
  const [row] = await db
    .insert(customerAddresses)
    .values({
      customerId,
      label: parsed.data.label,
      addressLine: parsed.data.addressLine,
      landmark: parsed.data.landmark ?? '',
      city: parsed.data.city,
      pincode: parsed.data.pincode,
      serviceAreaId: parsed.data.serviceAreaId ?? null,
      latitude: parsed.data.latitude != null ? parsed.data.latitude.toFixed(7) : null,
      longitude: parsed.data.longitude != null ? parsed.data.longitude.toFixed(7) : null,
      isDefault: parsed.data.isDefault ?? false,
    })
    .returning();
  res.status(201).json({ address: row });
});

// --- Technicians ---
router.get('/technicians', requireAuth, async (req: AuthRequest, res) => {
  const isAdmin =
    hasPermission(req.appUser!, 'TECHNICIANS', 'VIEW') ||
    hasPermission(req.appUser!, 'COMPLAINTS', 'VIEW') ||
    req.appUser!.roleCode === 'SUPER_ADMIN';

  if (!isAdmin && !req.appUser!.technicianId) {
    res.status(403).json({ error: 'Forbidden: Technician roster is restricted to staff and administrators.' });
    return;
  }

  const [techList, wallets, activeJobs, skills, areas] = await Promise.all([
    isAdmin
      ? db.select().from(technicians).orderBy(asc(technicians.id))
      : db.select().from(technicians).where(eq(technicians.id, req.appUser!.technicianId!)),
    isAdmin
      ? db.select().from(technicianWallets)
      : db.select().from(technicianWallets).where(eq(technicianWallets.technicianId, req.appUser!.technicianId!)),
    db
      .select({ assignedTechnicianId: complaints.assignedTechnicianId })
      .from(complaints)
      .where(inArray(complaints.status, ACTIVE_JOB_STATUSES)),
    db.select().from(technicianSkills),
    db.select().from(technicianServiceAreas),
  ]);

  const loadMap = new Map<number, number>();
  for (const j of activeJobs) {
    if (j.assignedTechnicianId) {
      loadMap.set(j.assignedTechnicianId, (loadMap.get(j.assignedTechnicianId) ?? 0) + 1);
    }
  }

  const enriched = techList.map((t) => {
    const wl = wallets.find((w) => w.technicianId === t.id);
    const activeCount = loadMap.get(t.id) ?? 0;
    return {
      ...t,
      activeJobs: activeCount,
      isFree: t.isActive && t.isVerified && t.status === 'AVAILABLE' && activeCount < t.maxActiveJobs,
      walletBalance: wl?.currentBalance ?? '0.00',
      cashInHand: wl?.cashInHand ?? '0.00',
      totalCommission: wl?.totalCommission ?? '0.00',
      totalPenalties: wl?.totalPenalties ?? '0.00',
      skillIds: skills.filter((s) => s.technicianId === t.id).map((s) => s.serviceTypeId),
      areaIds: areas.filter((a) => a.technicianId === t.id).map((a) => a.serviceAreaId),
    };
  });

  res.json({ technicians: enriched });
});

router.post('/technicians', requireAuth, requirePermission('TECHNICIANS', 'ADD'), async (req: AuthRequest, res) => {
  const schema = z.object({
    fullName: z.string().min(2).max(120),
    mobile: z.string().min(8).max(20),
    email: z.string().email().or(z.literal('')).optional(),
    city: z.string().default('Ahmedabad'),
    experienceYears: z.number().int().min(0).max(40).default(2),
    maxActiveJobs: z.number().int().min(1).max(10).default(3),
    currentLat: z.number().finite().min(-90).max(90).nullable().optional(),
    currentLng: z.number().finite().min(-180).max(180).nullable().optional(),
    skillIds: z.array(z.number().int()).default([]),
    areaIds: z.array(z.number().int()).default([]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid technician details required.' });
    return;
  }

  const empCode = `TECH-${Math.floor(200 + Math.random() * 799)}`;
  const [tech] = await db
    .insert(technicians)
    .values({
      employeeCode: empCode,
      fullName: parsed.data.fullName,
      mobile: parsed.data.mobile,
      email: parsed.data.email ?? '',
      city: parsed.data.city,
      experienceYears: parsed.data.experienceYears,
      maxActiveJobs: parsed.data.maxActiveJobs,
      currentLat: parsed.data.currentLat != null ? parsed.data.currentLat.toFixed(7) : null,
      currentLng: parsed.data.currentLng != null ? parsed.data.currentLng.toFixed(7) : null,
      isVerified: true,
      verificationStatus: 'APPROVED',
      status: 'AVAILABLE',
    })
    .returning();

  await db.insert(technicianWallets).values({ technicianId: tech.id }).onConflictDoNothing();

  for (const sid of parsed.data.skillIds) {
    await db.insert(technicianSkills).values({ technicianId: tech.id, serviceTypeId: sid }).onConflictDoNothing();
  }
  for (const aid of parsed.data.areaIds) {
    await db.insert(technicianServiceAreas).values({ technicianId: tech.id, serviceAreaId: aid }).onConflictDoNothing();
  }

  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'CREATE_TECHNICIAN', module: 'TECHNICIANS', recordId: tech.employeeCode, newValue: tech });
  res.status(201).json({ technician: tech });
});

router.patch('/technicians/:id/location', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid technician ID.' });
    return;
  }
  const isAdmin =
    hasPermission(req.appUser!, 'TECHNICIANS', 'EDIT') ||
    req.appUser!.roleCode === 'SUPER_ADMIN';
  if (!isAdmin && req.appUser!.technicianId !== id) {
    res.status(403).json({ error: 'Forbidden: You can only update your own technician location.' });
    return;
  }
  const schema = z.object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
    city: z.string().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
    return;
  }

  const updateFields: Partial<typeof technicians.$inferInsert> = {
    currentLat: parsed.data.latitude.toFixed(7),
    currentLng: parsed.data.longitude.toFixed(7),
    updatedAt: new Date(),
  };
  if (parsed.data.city && parsed.data.city.trim()) {
    updateFields.city = parsed.data.city.trim();
  }

  const [updated] = await db.update(technicians).set(updateFields).where(eq(technicians.id, id)).returning();
  if (!updated) {
    res.status(404).json({ error: 'Technician not found' });
    return;
  }
  res.json({ technician: updated });
});

router.patch('/technicians/:id', requireAuth, requirePermission('TECHNICIANS', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    fullName: z.string().min(2).max(120).optional(),
    mobile: z.string().min(8).max(20).optional(),
    email: z.string().email().or(z.literal('')).optional(),
    city: z.string().max(80).optional(),
    experienceYears: z.number().int().min(0).max(50).optional(),
    maxActiveJobs: z.number().int().min(1).max(20).optional(),
    currentLat: z.number().finite().min(-90).max(90).nullable().optional(),
    currentLng: z.number().finite().min(-180).max(180).nullable().optional(),
    status: z.enum(['AVAILABLE', 'BUSY', 'OFFLINE', 'SUSPENDED']).optional(),
    verificationStatus: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid update payload.' });
    return;
  }

  const updateFields: Partial<typeof technicians.$inferInsert> = { updatedAt: new Date() };
  if (parsed.data.fullName !== undefined) updateFields.fullName = parsed.data.fullName;
  if (parsed.data.mobile !== undefined) updateFields.mobile = parsed.data.mobile;
  if (parsed.data.email !== undefined) updateFields.email = parsed.data.email;
  if (parsed.data.city !== undefined) updateFields.city = parsed.data.city;
  if (parsed.data.experienceYears !== undefined) updateFields.experienceYears = parsed.data.experienceYears;
  if (parsed.data.maxActiveJobs !== undefined) updateFields.maxActiveJobs = parsed.data.maxActiveJobs;
  if (parsed.data.currentLat !== undefined) {
    updateFields.currentLat = parsed.data.currentLat != null ? parsed.data.currentLat.toFixed(7) : null;
  }
  if (parsed.data.currentLng !== undefined) {
    updateFields.currentLng = parsed.data.currentLng != null ? parsed.data.currentLng.toFixed(7) : null;
  }
  if (parsed.data.status) updateFields.status = parsed.data.status;
  if (parsed.data.verificationStatus) {
    updateFields.verificationStatus = parsed.data.verificationStatus;
    updateFields.isVerified = parsed.data.verificationStatus === 'APPROVED';
    if (parsed.data.verificationStatus === 'APPROVED') updateFields.status = 'AVAILABLE';
  }
  if (parsed.data.isActive !== undefined) updateFields.isActive = parsed.data.isActive;

  const [updated] = await db.update(technicians).set(updateFields).where(eq(technicians.id, id)).returning();
  if (!updated) {
    res.status(404).json({ error: 'Technician not found' });
    return;
  }

  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'UPDATE_TECHNICIAN', module: 'TECHNICIANS', recordId: updated.employeeCode, newValue: updateFields });
  res.json({ technician: updated });
});

router.delete('/technicians/:id', requireAuth, requirePermission('TECHNICIANS', 'DELETE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid technician ID' });
    return;
  }
  const [updated] = await db
    .update(technicians)
    .set({ isActive: false, status: 'OFFLINE', updatedAt: new Date() })
    .where(eq(technicians.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: 'Technician not found' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'DEACTIVATE_TECHNICIAN', module: 'TECHNICIANS', recordId: updated.employeeCode, newValue: { isActive: false } });
  res.json({ technician: updated });
});

// --- Users & Roles & Permission Matrix ---
router.get('/users', requireAuth, requirePermission('USERS_ROLES', 'VIEW'), async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const roleIdParam = req.query.roleId ? Number(req.query.roleId) : null;
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const conds = [];
  if (search) {
    conds.push(or(ilike(users.fullName, `%${search}%`), ilike(users.email, `%${search}%`), ilike(users.mobile, `%${search}%`)));
  }
  if (roleIdParam && Number.isFinite(roleIdParam)) {
    conds.push(eq(users.roleId, roleIdParam));
  }
  const whereClause = conds.length > 0 ? and(...conds) : undefined;

  const [rows, totalRes] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        mobile: users.mobile,
        roleId: users.roleId,
        roleName: roles.name,
        roleCode: roles.code,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id))
      .where(whereClause)
      .orderBy(desc(users.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ count: sql<number>`count(*)::int` }).from(users).where(whereClause),
  ]);

  res.json({ users: rows, total: totalRes[0]?.count ?? 0, page, limit });
});

router.patch('/users/:id', requireAuth, requirePermission('USERS_ROLES', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const schema = z.object({
    roleId: z.number().int().positive().optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user update payload.' });
    return;
  }
  if (id === req.appUser!.id && parsed.data.isActive === false) {
    res.status(400).json({ error: 'You cannot deactivate your own active administrator account.' });
    return;
  }
  const updateData: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (parsed.data.roleId !== undefined) updateData.roleId = parsed.data.roleId;
  if (parsed.data.isActive !== undefined) updateData.isActive = parsed.data.isActive;

  const [updated] = await db.update(users).set(updateData).where(eq(users.id, id)).returning();
  if (!updated) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'UPDATE_USER', module: 'USERS_ROLES', recordId: id, newValue: updateData });
  res.json({ user: updated });
});

router.get('/roles/matrix', requireAuth, requirePermission('USERS_ROLES', 'VIEW'), async (_req, res) => {
  const [roleList, permList, rpList] = await Promise.all([
    db.select().from(roles).orderBy(asc(roles.id)),
    db.select().from(permissions).orderBy(asc(permissions.module), asc(permissions.action)),
    db.select().from(rolePermissions),
  ]);

  res.json({ roles: roleList, permissions: permList, rolePermissions: rpList });
});

router.put('/roles/:id/permissions', requireAuth, requirePermission('USERS_ROLES', 'EDIT'), async (req: AuthRequest, res) => {
  const roleId = Number(req.params.id);
  if (!Number.isFinite(roleId) || roleId <= 0) {
    res.status(400).json({ error: 'Invalid role ID.' });
    return;
  }
  const schema = z.object({ permissionIds: z.array(z.number().int().positive()) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'permissionIds array of integers required' });
    return;
  }
  const { permissionIds } = parsed.data;

  await db.transaction(async (tx) => {
    await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
    if (permissionIds.length > 0) {
      await tx.insert(rolePermissions).values(
        permissionIds.map((pid) => ({ roleId, permissionId: pid, allowed: true }))
      );
    }
  });

  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'UPDATE_ROLE_PERMISSIONS', module: 'USERS_ROLES', recordId: roleId, newValue: { count: permissionIds.length } });
  res.json({ updated: true });
});

router.post('/roles', requireAuth, requirePermission('USERS_ROLES', 'ADD'), async (req: AuthRequest, res) => {
  const { name, description } = req.body as { name: string; description?: string };
  if (!name || name.trim().length < 2) {
    res.status(400).json({ error: 'Role name is required.' });
    return;
  }
  const code = name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  try {
    const [row] = await db
      .insert(roles)
      .values({ name: name.trim(), code, description: description ?? '', isSystem: false })
      .returning();
    await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'CREATE_ROLE', module: 'USERS_ROLES', recordId: row.code, newValue: row });
    res.status(201).json({ role: row });
  } catch {
    res.status(409).json({ error: 'Role already exists.' });
  }
});

router.put('/roles/:id', requireAuth, requirePermission('USERS_ROLES', 'EDIT'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({ name: z.string().min(2).max(80).optional(), description: z.string().max(300).optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid role update payload.' });
    return;
  }
  const [updated] = await db.update(roles).set(parsed.data).where(eq(roles.id, id)).returning();
  if (!updated) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }
  await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'UPDATE_ROLE', module: 'USERS_ROLES', recordId: updated.code, newValue: updated });
  res.json({ role: updated });
});

router.delete('/roles/:id', requireAuth, requirePermission('USERS_ROLES', 'DELETE'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid role ID.' });
    return;
  }
  const [existing] = await db.select().from(roles).where(eq(roles.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }
  if (existing.isSystem) {
    res.status(400).json({ error: 'System roles cannot be deleted.' });
    return;
  }
  try {
    await db.transaction(async (tx) => {
      await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, id));
      await tx.delete(roles).where(eq(roles.id, id));
    });
    await logAudit({ userId: req.appUser?.id, username: req.appUser?.fullName ?? 'Admin', action: 'DELETE_ROLE', module: 'USERS_ROLES', recordId: existing.code });
    res.json({ deleted: true });
  } catch {
    res.status(409).json({ error: 'Cannot delete a role currently assigned to users.' });
  }
});

export default router;
