import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, and } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users, roles, permissions, rolePermissions, customers, technicians } from '../db/schema.ts';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  mobile: string;
  avatarUrl: string;
  roleId: number | null;
  roleCode: string;
  roleName: string;
  isActive: boolean;
  permissions: Set<string>;
  customerId: number | null;
  technicianId: number | null;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  appUser?: AppUser;
}

const INITIAL_OWNER_EMAIL = 'shingadiyaparth74@gmail.com';

export async function ensureCustomerProfile(
  userRow: { id: number; fullName: string; mobile?: string | null; email?: string | null },
  overrides?: { mobile?: string; defaultAddress?: string; serviceAreaId?: number | null }
): Promise<number | null> {
  const existing = await db
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.userId, userRow.id))
    .limit(1);
  if (existing[0]) {
    return existing[0].id;
  }

  // Use a user-scoped prefix so auto-created profiles never collide with seeded CUST-00001..CUST-00005 rows.
  const baseCode = `CUST-U${String(userRow.id).padStart(5, '0')}`;
  const mobileValue = overrides?.mobile?.trim() || userRow.mobile?.trim() || '';

  const tryInsert = async (customerCode: string): Promise<number | null> => {
    const inserted = await db
      .insert(customers)
      .values({
        userId: userRow.id,
        customerCode,
        fullName: userRow.fullName || 'Customer',
        mobile: mobileValue || '0000000000',
        email: userRow.email || '',
        defaultAddress: overrides?.defaultAddress ?? '',
        serviceAreaId: overrides?.serviceAreaId ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: customers.id });
    return inserted[0]?.id ?? null;
  };

  let createdId = await tryInsert(baseCode);
  if (!createdId) {
    // Re-check by userId in case of a concurrent request
    const refetchByUser = await db
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.userId, userRow.id))
      .limit(1);
    if (refetchByUser[0]) return refetchByUser[0].id;

    // Fallback unique code in case baseCode was already taken manually
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    createdId = await tryInsert(`CUST-U${userRow.id}-${suffix}`);
  }
  return createdId;
}

async function loadAppUser(uid: string, email: string, displayName: string, photoURL: string): Promise<AppUser> {
  // Check existing user
  const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  let userRow = existing[0];

  if (!userRow) {
    // Determine role for new user
    const allRoles = await db.select().from(roles);
    const superAdminRole = allRoles.find((r) => r.code === 'SUPER_ADMIN');
    const customerRole = allRoles.find((r) => r.code === 'CUSTOMER');

    // Grant SUPER_ADMIN to initial owner email or very first user if no super admin exists
    let assignedRoleId = customerRole?.id ?? null;
    if (superAdminRole) {
      const existingAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.roleId, superAdminRole.id))
        .limit(1);

      if (email.toLowerCase() === INITIAL_OWNER_EMAIL || existingAdmins.length === 0) {
        assignedRoleId = superAdminRole.id;
      }
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        fullName: displayName || email.split('@')[0] || 'User',
        avatarUrl: photoURL || '',
        roleId: assignedRoleId,
        isActive: true,
        lastLoginAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();
    userRow = inserted[0];
  } else {
    // Update last login quietly
    await db
      .update(users)
      .set({ lastLoginAt: new Date(), email })
      .where(eq(users.id, userRow.id));
  }

  let roleCode = 'CUSTOMER';
  let roleName = 'Customer';
  const permSet = new Set<string>();

  if (userRow.roleId) {
    const roleRows = await db.select().from(roles).where(eq(roles.id, userRow.roleId)).limit(1);
    if (roleRows[0]) {
      roleCode = roleRows[0].code;
      roleName = roleRows[0].name;

      const rpRows = await db
        .select({ code: permissions.code, allowed: rolePermissions.allowed })
        .from(rolePermissions)
        .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
        .where(and(eq(rolePermissions.roleId, roleRows[0].id), eq(rolePermissions.allowed, true)));

      for (const rp of rpRows) {
        permSet.add(rp.code);
      }
    }
  }

  // Always ensure a personal customer profile exists so every role (including admins switching portals) can save addresses & book services seamlessly
  const customerId = await ensureCustomerProfile({
    id: userRow.id,
    fullName: userRow.fullName,
    mobile: userRow.mobile,
    email: userRow.email,
  });

  const techRows = await db.select().from(technicians).where(eq(technicians.userId, userRow.id)).limit(1);
  const technicianId = techRows[0]?.id ?? null;

  return {
    id: userRow.id,
    uid: userRow.uid,
    email: userRow.email,
    fullName: userRow.fullName,
    mobile: userRow.mobile ?? '',
    avatarUrl: userRow.avatarUrl ?? '',
    roleId: userRow.roleId,
    roleCode,
    roleName,
    isActive: userRow.isActive,
    permissions: permSet,
    customerId,
    technicianId,
  };
}

// [TEMP DIRECT ACCESS] Set to false (or set env DISABLE_PREVIEW_AUTH=true) to restore mandatory Firebase login.
const TEMP_DIRECT_ACCESS = true;

async function loadDirectAccessUser(portalRaw: unknown): Promise<AppUser> {
  const portal =
    portalRaw === 'admin' || portalRaw === 'technician' || portalRaw === 'customer'
      ? portalRaw
      : 'customer';

  if (portal === 'admin') {
    const owner = await db
      .select()
      .from(users)
      .where(eq(users.email, INITIAL_OWNER_EMAIL))
      .limit(1);
    if (owner[0]) {
      return loadAppUser(owner[0].uid, owner[0].email, owner[0].fullName, owner[0].avatarUrl ?? '');
    }
    return loadAppUser('preview-admin', INITIAL_OWNER_EMAIL, 'Admin User', '');
  }

  if (portal === 'technician') {
    const allRoles = await db.select().from(roles);
    const techRole = allRoles.find((r) => r.code === 'TECHNICIAN');
    const techUid = 'preview-technician';
    const techEmail = 'technician@aerocool.demo';

    // Ensure the demo technician user has the TECHNICIAN role
    const existingUser = await db.select().from(users).where(eq(users.uid, techUid)).limit(1);
    let userRow = existingUser[0];
    if (!userRow) {
      const [inserted] = await db
        .insert(users)
        .values({
          uid: techUid,
          email: techEmail,
          fullName: 'Kiran Desai',
          mobile: '9825010103',
          roleId: techRole?.id ?? null,
          isActive: true,
          lastLoginAt: new Date(),
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { lastLoginAt: new Date(), updatedAt: new Date() },
        })
        .returning();
      userRow = inserted;
    } else if (techRole && userRow.roleId !== techRole.id) {
      const [updated] = await db
        .update(users)
        .set({ roleId: techRole.id, updatedAt: new Date() })
        .where(eq(users.id, userRow.id))
        .returning();
      userRow = updated;
    }

    // Link to the first verified active technician if not already linked
    const alreadyLinked = await db
      .select()
      .from(technicians)
      .where(eq(technicians.userId, userRow.id))
      .limit(1);

    if (!alreadyLinked[0]) {
      const allTechs = await db.select().from(technicians);
      const target =
        allTechs.find((t) => t.isVerified && t.isActive && t.status === 'AVAILABLE' && !t.userId) ||
        allTechs.find((t) => t.isVerified && t.isActive && !t.userId) ||
        allTechs.find((t) => !t.userId);
      if (target) {
        await db
          .update(technicians)
          .set({ userId: userRow.id, updatedAt: new Date() })
          .where(eq(technicians.id, target.id));
        if (target.fullName && userRow.fullName !== target.fullName) {
          await db
            .update(users)
            .set({ fullName: target.fullName, mobile: target.mobile, updatedAt: new Date() })
            .where(eq(users.id, userRow.id));
        }
      }
    }

    return loadAppUser(techUid, techEmail, userRow.fullName, '');
  }

  // Customer portal direct access user
  const allRoles = await db.select().from(roles);
  const custRole = allRoles.find((r) => r.code === 'CUSTOMER');
  const custUid = 'preview-customer';
  const custEmail = 'customer@aerocool.demo';

  const existingUser = await db.select().from(users).where(eq(users.uid, custUid)).limit(1);
  if (!existingUser[0]) {
    await db
      .insert(users)
      .values({
        uid: custUid,
        email: custEmail,
        fullName: 'Rahul Mehta',
        mobile: '9898011223',
        roleId: custRole?.id ?? null,
        isActive: true,
        lastLoginAt: new Date(),
      })
      .onConflictDoNothing();
  } else if (custRole && existingUser[0].roleId !== custRole.id) {
    await db
      .update(users)
      .set({ roleId: custRole.id, updatedAt: new Date() })
      .where(eq(users.id, existingUser[0].id));
  }

  return loadAppUser(custUid, custEmail, 'Rahul Mehta', '');
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  const directAccessEnabled = TEMP_DIRECT_ACCESS && process.env['DISABLE_PREVIEW_AUTH'] !== 'true';

  // If no Firebase Bearer token is sent and temporary direct access is enabled, load the role user for the active portal URL.
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    if (directAccessEnabled) {
      try {
        req.appUser = await loadDirectAccessUser(req.headers['x-demo-portal']);
        next();
        return;
      } catch (err) {
        console.error('Direct access user error:', err);
        res.status(500).json({ error: 'Unable to load preview user profile.' });
        return;
      }
    }
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    const appUser = await loadAppUser(
      decoded.uid,
      decoded.email ?? '',
      typeof decoded.name === 'string' ? decoded.name : '',
      typeof decoded.picture === 'string' ? decoded.picture : ''
    );

    if (!appUser.isActive) {
      res.status(403).json({ error: 'Your account has been deactivated. Please contact an administrator.' });
      return;
    }

    req.appUser = appUser;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
};

export function hasPermission(user: AppUser, module: string, action: string): boolean {
  if (user.roleCode === 'SUPER_ADMIN') return true;
  const code = `${module.toUpperCase()}:${action.toUpperCase()}`;
  return user.permissions.has(code);
}

export function requirePermission(module: string, action: string) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const user = req.appUser;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!hasPermission(user, module, action)) {
      res.status(403).json({ error: `Forbidden: Missing ${module} ${action} permission` });
      return;
    }
    next();
  };
}

export function requireAdminAccess(req: AuthRequest, res: Response, next: NextFunction): void {
  const user = req.appUser;
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const adminRoles = ['SUPER_ADMIN', 'ADMIN', 'COMPLAINT_MANAGER', 'ACCOUNTS_USER', 'SERVICE_MANAGER'];
  if (!adminRoles.includes(user.roleCode) && user.permissions.size === 0) {
    res.status(403).json({ error: 'Forbidden: Administrator access required' });
    return;
  }
  next();
}
