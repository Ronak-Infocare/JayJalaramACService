import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  roles,
  permissions,
  rolePermissions,
  serviceAreas,
  acBrands,
  acTypes,
  serviceTypes,
  spareParts,
  penaltyRules,
  commissionRules,
  customers,
  customerAddresses,
  technicians,
  technicianSkills,
  technicianServiceAreas,
  technicianWallets,
  walletTransactions,
  complaints,
  complaintStatusHistory,
  payments,
  cashSettlements,
  technicianPenalties,
  customerFeedback,
  notifications,
  applicationSettings,
  auditLogs,
} from './schema.ts';

const SYSTEM_ROLES = [
  { code: 'SUPER_ADMIN', name: 'Super Admin', description: 'Full unrestricted ERP and financial access', isSystem: true },
  { code: 'ADMIN', name: 'Admin', description: 'Operational administrator across all business modules', isSystem: true },
  { code: 'COMPLAINT_MANAGER', name: 'Complaint Manager', description: 'Manage complaints, dispatch, and assignments', isSystem: true },
  { code: 'ACCOUNTS_USER', name: 'Accounts User', description: 'Manage payments, wallets, settlements, and financial reports', isSystem: true },
  { code: 'SERVICE_MANAGER', name: 'Service Manager', description: 'Manage service masters, technicians, and quality feedback', isSystem: true },
  { code: 'TECHNICIAN', name: 'Technician', description: 'Field technician mobile & web operations portal', isSystem: true },
  { code: 'CUSTOMER', name: 'Customer', description: 'Customer service booking and tracking portal', isSystem: true },
];

const MODULES = [
  'DASHBOARD',
  'COMPLAINTS',
  'CUSTOMERS',
  'TECHNICIANS',
  'MASTERS',
  'PAYMENTS',
  'WALLETS',
  'PENALTIES',
  'SETTLEMENTS',
  'REPORTS',
  'FEEDBACK',
  'USERS_ROLES',
  'SETTINGS',
  'AUDIT_LOGS',
];

const ACTIONS = ['VIEW', 'ADD', 'EDIT', 'DELETE', 'APPROVE', 'EXPORT', 'PAYMENT_MANAGE'];

export async function runSeed(): Promise<{ seeded: boolean; message: string }> {
  // Check if roles & service types already seeded
  const existingRoles = await db.select().from(roles);
  const roleMap = new Map<string, number>();

  for (const r of SYSTEM_ROLES) {
    const found = existingRoles.find((e) => e.code === r.code);
    if (found) {
      roleMap.set(r.code, found.id);
    } else {
      const [inserted] = await db.insert(roles).values(r).onConflictDoNothing().returning();
      if (inserted) roleMap.set(r.code, inserted.id);
    }
  }

  // Permissions
  const existingPerms = await db.select().from(permissions);
  const permMap = new Map<string, number>();
  for (const mod of MODULES) {
    for (const action of ACTIONS) {
      const code = `${mod}:${action}`;
      const found = existingPerms.find((p) => p.code === code);
      if (found) {
        permMap.set(code, found.id);
      } else {
        const [inserted] = await db
          .insert(permissions)
          .values({
            module: mod,
            screen: mod.replace('_', ' '),
            action,
            code,
            description: `${action} access for ${mod}`,
          })
          .onConflictDoNothing()
          .returning();
        if (inserted) permMap.set(code, inserted.id);
      }
    }
  }

  // Role Permission Grants
  const grantMatrix: Record<string, string[]> = {
    SUPER_ADMIN: Array.from(permMap.keys()),
    ADMIN: Array.from(permMap.keys()).filter((c) => c !== 'USERS_ROLES:DELETE'),
    COMPLAINT_MANAGER: Array.from(permMap.keys()).filter((c) =>
      ['DASHBOARD', 'COMPLAINTS', 'CUSTOMERS', 'TECHNICIANS', 'FEEDBACK', 'REPORTS'].some((m) => c.startsWith(m))
    ),
    ACCOUNTS_USER: Array.from(permMap.keys()).filter((c) =>
      ['DASHBOARD', 'PAYMENTS', 'WALLETS', 'PENALTIES', 'SETTLEMENTS', 'REPORTS'].some((m) => c.startsWith(m))
    ),
    SERVICE_MANAGER: Array.from(permMap.keys()).filter((c) =>
      ['DASHBOARD', 'TECHNICIANS', 'MASTERS', 'COMPLAINTS', 'FEEDBACK', 'REPORTS'].some((m) => c.startsWith(m))
    ),
  };

  for (const [roleCode, codes] of Object.entries(grantMatrix)) {
    const roleId = roleMap.get(roleCode);
    if (!roleId) continue;
    for (const code of codes) {
      const permissionId = permMap.get(code);
      if (!permissionId) continue;
      await db
        .insert(rolePermissions)
        .values({ roleId, permissionId, allowed: true })
        .onConflictDoNothing();
    }
  }

  // Check if sample business records already exist
  const existingServices = await db.select().from(serviceTypes);
  if (existingServices.length > 0) {
    return { seeded: false, message: 'Database already initialized with master and operational data.' };
  }

  // Application Settings
  const defaultSettings = [
    { key: 'COMPANY_NAME', value: 'AeroCool AC Services Pvt. Ltd.', category: 'GENERAL', description: 'Business display name on invoices' },
    { key: 'COMPANY_GSTIN', value: '24AABCA9876K1Z5', category: 'GENERAL', description: 'GST identification number' },
    { key: 'COMPANY_PHONE', value: '+91 98250 11223', category: 'GENERAL', description: 'Customer support helpline' },
    { key: 'COMPANY_ADDRESS', value: '402, Meridian Business Tower, SG Highway, Ahmedabad - 380054', category: 'GENERAL', description: 'Registered office address' },
    { key: 'AUTO_ASSIGN_ENABLED', value: 'true', category: 'ASSIGNMENT', description: 'Enable automatic technician assignment' },
    { key: 'AUTO_ASSIGN_TIMEOUT_MINUTES', value: '15', category: 'ASSIGNMENT', description: 'Technician response timeout in minutes' },
    { key: 'AUTO_ASSIGN_MAX_RETRIES', value: '3', category: 'ASSIGNMENT', description: 'Max auto-reassignment retries before escalating to admin' },
    { key: 'CANCELLATION_FEE_PERCENT', value: '15', category: 'POLICY', description: 'Cancellation fee percentage after technician arrives' },
    { key: 'FREE_CANCELLATION_HOURS', value: '2', category: 'POLICY', description: 'Hours before slot with free cancellation' },
    { key: 'RAZORPAY_MODE', value: 'SANDBOX', category: 'PAYMENT', description: 'Payment gateway operating mode' },
    { key: 'NOTIFICATION_CHANNELS', value: 'IN_APP,EMAIL,FCM', category: 'NOTIFICATION', description: 'Active notification channels' },
  ];
  await db.insert(applicationSettings).values(defaultSettings).onConflictDoNothing();

  // Service Areas
  const areaRows = await db
    .insert(serviceAreas)
    .values([
      { name: 'SG Highway & Bodakdev', city: 'Ahmedabad', state: 'Gujarat', pincodePrefix: '380054' },
      { name: 'Satellite & Prahlad Nagar', city: 'Ahmedabad', state: 'Gujarat', pincodePrefix: '380015' },
      { name: 'Navrangpura & CG Road', city: 'Ahmedabad', state: 'Gujarat', pincodePrefix: '380009' },
      { name: 'Bopal & South Bopal', city: 'Ahmedabad', state: 'Gujarat', pincodePrefix: '380058' },
      { name: 'Maninagar & Kankaria', city: 'Ahmedabad', state: 'Gujarat', pincodePrefix: '380008' },
    ])
    .returning();

  // AC Brands
  const brandRows = await db
    .insert(acBrands)
    .values([
      { name: 'Daikin', country: 'Japan' },
      { name: 'Voltas', country: 'India' },
      { name: 'LG', country: 'South Korea' },
      { name: 'Samsung', country: 'South Korea' },
      { name: 'Blue Star', country: 'India' },
      { name: 'Hitachi', country: 'Japan' },
      { name: 'Carrier', country: 'USA' },
      { name: 'Panasonic', country: 'Japan' },
    ])
    .returning();

  // AC Types
  const acTypeRows = await db
    .insert(acTypes)
    .values([
      { name: 'Split AC', description: 'Wall-mounted residential/office split unit (1.0 - 2.0 Ton)' },
      { name: 'Inverter Split AC', description: 'Variable speed energy-efficient split AC' },
      { name: 'Window AC', description: 'Single-body window-mounted AC unit' },
      { name: 'Cassette AC', description: 'Ceiling-mounted 4-way commercial cassette unit' },
      { name: 'Ductable / VRF', description: 'Centralized commercial HVAC ducted system' },
    ])
    .returning();

  // Service Types (Exact pricing specified in prompt!)
  const svcRows = await db
    .insert(serviceTypes)
    .values([
      {
        name: 'AC Service',
        code: 'AC_SERVICE',
        customerCharge: '1000.00',
        technicianAmount: '700.00',
        platformAmount: '300.00',
        commissionType: 'FIXED',
        commissionValue: '700.00',
        estimatedMinutes: 60,
        description: 'Foam-jet deep coil cleaning, filter wash, drain tray flush, and cooling performance check.',
        imageUrl: '/src/assets/images/service_ac_cleaning_1798193093800.jpg',
      },
      {
        name: 'Gas Filling',
        code: 'GAS_FILLING',
        customerCharge: '2500.00',
        technicianAmount: '1800.00',
        platformAmount: '700.00',
        commissionType: 'FIXED',
        commissionValue: '1800.00',
        estimatedMinutes: 90,
        description: 'Vacuum leak testing, brazing check, and precision R32/R410A refrigerant pressure refill.',
        imageUrl: '/src/assets/images/service_gas_filling_1798193096343.jpg',
      },
      {
        name: 'Repair',
        code: 'REPAIR',
        customerCharge: '1500.00',
        technicianAmount: '1000.00',
        platformAmount: '500.00',
        commissionType: 'FIXED',
        commissionValue: '1000.00',
        estimatedMinutes: 90,
        description: 'Full electrical and mechanical fault diagnosis, PCB troubleshooting, capacitor/relay repair.',
        imageUrl: '/src/assets/images/service_ac_repair_1798193099867.jpg',
      },
      {
        name: 'AC Installation',
        code: 'AC_INSTALL',
        customerCharge: '1800.00',
        technicianAmount: '1250.00',
        platformAmount: '550.00',
        commissionType: 'FIXED',
        commissionValue: '1250.00',
        estimatedMinutes: 120,
        description: 'Indoor/outdoor mounting, core drilling, copper flare connections, vacuuming, and test run.',
        imageUrl: '/src/assets/images/ac_service_hero_1798193094837.jpg',
      },
    ])
    .returning();

  // Commission Rules
  await db.insert(commissionRules).values([
    {
      name: 'Standard AC Service Payout',
      scope: 'SERVICE',
      serviceTypeId: svcRows[0].id,
      calcType: 'FIXED',
      technicianValue: '700.00',
      priority: 1,
    },
    {
      name: 'Standard Gas Filling Payout',
      scope: 'SERVICE',
      serviceTypeId: svcRows[1].id,
      calcType: 'FIXED',
      technicianValue: '1800.00',
      priority: 1,
    },
    {
      name: 'Standard Repair Payout',
      scope: 'SERVICE',
      serviceTypeId: svcRows[2].id,
      calcType: 'FIXED',
      technicianValue: '1000.00',
      priority: 1,
    },
  ]);

  // Spare Parts Master
  await db.insert(spareParts).values([
    { name: '45uF Dual Run Capacitor', sku: 'CAP-45UF', category: 'Electrical', unitPrice: '450.00', stockQty: 42, unit: 'pcs' },
    { name: 'Inverter Fan Motor (Indoor)', sku: 'MTR-INV-IN', category: 'Motors', unitPrice: '1850.00', stockQty: 14, unit: 'pcs' },
    { name: 'Copper Flare Pipe (per ft)', sku: 'COP-PIPE-FT', category: 'Piping', unitPrice: '280.00', stockQty: 120, unit: 'ft' },
    { name: 'R32 Refrigerant Top-Up (per kg)', sku: 'GAS-R32', category: 'Refrigerant', unitPrice: '900.00', stockQty: 30, unit: 'kg' },
    { name: 'Universal Split AC Contactor', sku: 'RLY-CONT-1', category: 'Electrical', unitPrice: '650.00', stockQty: 26, unit: 'pcs' },
    { name: 'Drain Hose Flexible Pipe', sku: 'DRN-PIPE', category: 'Plumbing', unitPrice: '180.00', stockQty: 60, unit: 'pcs' },
  ]);

  // Penalty Master Rules
  const pRules = await db
    .insert(penaltyRules)
    .values([
      {
        code: 'PEN-REJ',
        name: 'Complaint Rejection Penalty',
        penaltyType: 'REJECTION',
        calcType: 'FIXED',
        amount: '100.00',
        requiresApproval: true,
        conditionNotes: 'Applied after 3 consecutive unexcused rejections',
      },
      {
        code: 'PEN-LATE',
        name: 'Late Arrival Penalty',
        penaltyType: 'LATE_ARRIVAL',
        calcType: 'FIXED',
        amount: '150.00',
        requiresApproval: true,
        conditionNotes: 'Arriving more than 30 minutes past promised appointment slot',
      },
      {
        code: 'PEN-CUST',
        name: 'Customer Complaint Penalty',
        penaltyType: 'CUSTOMER_COMPLAINT',
        calcType: 'FIXED',
        amount: '250.00',
        requiresApproval: true,
        conditionNotes: 'Verified service quality complaint or repeat callback',
      },
      {
        code: 'PEN-CANC',
        name: 'Job Cancellation Penalty',
        penaltyType: 'CANCELLATION',
        calcType: 'FIXED',
        amount: '200.00',
        requiresApproval: true,
        conditionNotes: 'Last-minute technician cancellation after acceptance',
      },
      {
        code: 'PEN-SETL',
        name: 'Cash Settlement Delay Penalty',
        penaltyType: 'SETTLEMENT_DELAY',
        calcType: 'PERCENTAGE',
        amount: '5.00',
        requiresApproval: true,
        conditionNotes: '5% of unsettled cash held beyond 48 hours',
      },
    ])
    .returning();

  // Technicians
  const techRows = await db
    .insert(technicians)
    .values([
      {
        employeeCode: 'TECH-101',
        fullName: 'Rajesh Patel',
        mobile: '9825101101',
        email: 'rajesh.patel@aerocool.in',
        city: 'Ahmedabad',
        experienceYears: 7,
        isVerified: true,
        verificationStatus: 'APPROVED',
        status: 'AVAILABLE',
        avgRating: '4.90',
        totalRatings: 42,
        acceptedCount: 58,
        rejectedCount: 2,
      },
      {
        employeeCode: 'TECH-102',
        fullName: 'Amit Sharma',
        mobile: '9825101102',
        email: 'amit.sharma@aerocool.in',
        city: 'Ahmedabad',
        experienceYears: 5,
        isVerified: true,
        verificationStatus: 'APPROVED',
        status: 'BUSY',
        avgRating: '4.75',
        totalRatings: 31,
        acceptedCount: 44,
        rejectedCount: 3,
      },
      {
        employeeCode: 'TECH-103',
        fullName: 'Kiran Desai',
        mobile: '9825101103',
        email: 'kiran.desai@aerocool.in',
        city: 'Ahmedabad',
        experienceYears: 6,
        isVerified: true,
        verificationStatus: 'APPROVED',
        status: 'AVAILABLE',
        avgRating: '4.82',
        totalRatings: 27,
        acceptedCount: 39,
        rejectedCount: 1,
      },
      {
        employeeCode: 'TECH-104',
        fullName: 'Vikram Rathod',
        mobile: '9825101104',
        email: 'vikram.rathod@aerocool.in',
        city: 'Ahmedabad',
        experienceYears: 4,
        isVerified: true,
        verificationStatus: 'APPROVED',
        status: 'AVAILABLE',
        avgRating: '4.50',
        totalRatings: 19,
        acceptedCount: 28,
        rejectedCount: 4,
      },
      {
        employeeCode: 'TECH-105',
        fullName: 'Suresh Parmar',
        mobile: '9825101105',
        email: 'suresh.parmar@aerocool.in',
        city: 'Ahmedabad',
        experienceYears: 3,
        isVerified: false,
        verificationStatus: 'PENDING',
        status: 'OFFLINE',
        avgRating: '4.60',
        totalRatings: 8,
        acceptedCount: 12,
        rejectedCount: 1,
      },
    ])
    .returning();

  // Assign skills and areas to technicians
  for (const tech of techRows) {
    for (const svc of svcRows) {
      await db
        .insert(technicianSkills)
        .values({ technicianId: tech.id, serviceTypeId: svc.id, skillLevel: 'EXPERT' })
        .onConflictDoNothing();
    }
    await db
      .insert(technicianServiceAreas)
      .values([
        { technicianId: tech.id, serviceAreaId: areaRows[0].id },
        { technicianId: tech.id, serviceAreaId: areaRows[1].id },
        { technicianId: tech.id, serviceAreaId: areaRows[tech.id % areaRows.length].id },
      ])
      .onConflictDoNothing();
  }

  // Initialize technician wallets
  const walletInit = [
    { tech: techRows[0], balance: 4200, credit: 5400, debit: 1200, comm: 5400, pen: 0, cash: 1000, online: 4500 },
    { tech: techRows[1], balance: 2850, credit: 3500, debit: 650, comm: 3500, pen: 150, cash: 1500, online: 2500 },
    { tech: techRows[2], balance: 3100, credit: 3100, debit: 0, comm: 3100, pen: 0, cash: 0, online: 3500 },
    { tech: techRows[3], balance: 1650, credit: 1800, debit: 150, comm: 1800, pen: 150, cash: 2500, online: 0 },
    { tech: techRows[4], balance: 0, credit: 0, debit: 0, comm: 0, pen: 0, cash: 0, online: 0 },
  ];

  const walletRows = [];
  for (const w of walletInit) {
    const [wl] = await db
      .insert(technicianWallets)
      .values({
        technicianId: w.tech.id,
        openingBalance: '0.00',
        currentBalance: w.balance.toFixed(2),
        totalCredit: w.credit.toFixed(2),
        totalDebit: w.debit.toFixed(2),
        totalCommission: w.comm.toFixed(2),
        totalPenalties: w.pen.toFixed(2),
        cashInHand: w.cash.toFixed(2),
        onlineCollected: w.online.toFixed(2),
      })
      .returning();
    walletRows.push(wl);
  }

  // Customers
  const custRows = await db
    .insert(customers)
    .values([
      {
        customerCode: 'CUST-00001',
        fullName: 'Meera Joshi',
        mobile: '9879100001',
        email: 'meera.joshi@example.com',
        defaultAddress: 'B-402, Shivalik Shilp, SG Highway, Ahmedabad',
        serviceAreaId: areaRows[0].id,
      },
      {
        customerCode: 'CUST-00002',
        fullName: 'Rohan Mehta',
        mobile: '9879100002',
        email: 'rohan.mehta@example.com',
        defaultAddress: '12, Anand Vihar Bungalows, Satellite, Ahmedabad',
        serviceAreaId: areaRows[1].id,
      },
      {
        customerCode: 'CUST-00003',
        fullName: 'Priya Nair',
        mobile: '9879100003',
        email: 'priya.nair@example.com',
        defaultAddress: '704, Emerald Residency, CG Road, Ahmedabad',
        serviceAreaId: areaRows[2].id,
      },
      {
        customerCode: 'CUST-00004',
        fullName: 'Arjun Trivedi',
        mobile: '9879100004',
        email: 'arjun.trivedi@example.com',
        defaultAddress: 'A-203, Gala Haven, South Bopal, Ahmedabad',
        serviceAreaId: areaRows[3].id,
      },
      {
        customerCode: 'CUST-00005',
        fullName: 'Neha Kulkarni',
        mobile: '9879100005',
        email: 'neha.kulkarni@example.com',
        defaultAddress: '15, Surya Society, Maninagar, Ahmedabad',
        serviceAreaId: areaRows[4].id,
      },
    ])
    .returning();

  for (const c of custRows) {
    await db.insert(customerAddresses).values({
      customerId: c.id,
      label: 'Home',
      addressLine: c.defaultAddress ?? '',
      city: 'Ahmedabad',
      pincode: '380054',
      serviceAreaId: c.serviceAreaId,
      isDefault: true,
    });
  }

  // Helper dates spanning the last 10 days
  const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000);
  const dateStr = (d: number) => daysAgo(d).toISOString().slice(0, 10);

  // Sample realistic Complaints across statuses and dates
  const complaintSpecs = [
    {
      num: 'ACR-2026-000001',
      cust: custRows[0],
      tech: techRows[0],
      svc: svcRows[0],
      brand: brandRows[0],
      acType: acTypeRows[1],
      area: areaRows[0],
      desc: 'Annual foam-jet servicing required for living room 1.5 Ton inverter AC.',
      status: 'COMPLETED',
      payStatus: 'VERIFIED',
      payMode: 'ONLINE',
      days: 6,
      settled: true,
    },
    {
      num: 'ACR-2026-000002',
      cust: custRows[1],
      tech: techRows[1],
      svc: svcRows[1],
      brand: brandRows[1],
      acType: acTypeRows[0],
      area: areaRows[1],
      desc: 'Low cooling output, suspected R32 gas leakage near outdoor valve.',
      status: 'COMPLETED',
      payStatus: 'VERIFIED',
      payMode: 'ONLINE',
      days: 5,
      settled: true,
    },
    {
      num: 'ACR-2026-000003',
      cust: custRows[2],
      tech: techRows[2],
      svc: svcRows[2],
      brand: brandRows[2],
      acType: acTypeRows[1],
      area: areaRows[2],
      desc: 'AC indoor unit blinking error code CH05 and shutting down after 10 minutes.',
      status: 'COMPLETED',
      payStatus: 'PAID',
      payMode: 'CASH',
      days: 3,
      settled: true,
    },
    {
      num: 'ACR-2026-000004',
      cust: custRows[3],
      tech: techRows[3],
      svc: svcRows[1],
      brand: brandRows[3],
      acType: acTypeRows[0],
      area: areaRows[3],
      desc: 'Full refrigerant gas refill needed after relocation.',
      status: 'COMPLETED',
      payStatus: 'PAID',
      payMode: 'CASH',
      days: 2,
      settled: true,
    },
    {
      num: 'ACR-2026-000005',
      cust: custRows[4],
      tech: techRows[0],
      svc: svcRows[0],
      brand: brandRows[4],
      acType: acTypeRows[2],
      area: areaRows[4],
      desc: 'Dust build-up causing foul odor and weak airflow.',
      status: 'COMPLETED',
      payStatus: 'VERIFIED',
      payMode: 'CASH',
      days: 1,
      settled: true,
    },
    {
      num: 'ACR-2026-000006',
      cust: custRows[0],
      tech: techRows[1],
      svc: svcRows[2],
      brand: brandRows[5],
      acType: acTypeRows[1],
      area: areaRows[0],
      desc: 'Loud vibration noise from outdoor compressor unit during startup.',
      status: 'WORK_STARTED',
      payStatus: 'PENDING',
      payMode: null,
      days: 0,
      settled: false,
    },
    {
      num: 'ACR-2026-000007',
      cust: custRows[1],
      tech: techRows[2],
      svc: svcRows[0],
      brand: brandRows[6],
      acType: acTypeRows[0],
      area: areaRows[1],
      desc: 'Water dripping continuously from indoor blower tray.',
      status: 'TECHNICIAN_ON_THE_WAY',
      payStatus: 'PENDING',
      payMode: null,
      days: 0,
      settled: false,
    },
    {
      num: 'ACR-2026-000008',
      cust: custRows[2],
      tech: null,
      svc: svcRows[1],
      brand: brandRows[7],
      acType: acTypeRows[1],
      area: areaRows[2],
      desc: 'Bedroom split AC blowing warm air even at 18°C setting.',
      status: 'PENDING_ASSIGNMENT',
      payStatus: 'PENDING',
      payMode: null,
      days: 0,
      settled: false,
    },
    {
      num: 'ACR-2026-000009',
      cust: custRows[3],
      tech: techRows[0],
      svc: svcRows[3],
      brand: brandRows[0],
      acType: acTypeRows[1],
      area: areaRows[3],
      desc: 'New 1.5 Ton Daikin Inverter Split AC wall mounting and commissioning.',
      status: 'TECHNICIAN_ASSIGNED',
      payStatus: 'PENDING',
      payMode: null,
      days: 0,
      settled: false,
    },
    {
      num: 'ACR-2026-000010',
      cust: custRows[4],
      tech: null,
      svc: svcRows[2],
      brand: brandRows[1],
      acType: acTypeRows[2],
      area: areaRows[4],
      desc: 'Customer rescheduled installation out of city.',
      status: 'CANCELLED',
      payStatus: 'PENDING',
      payMode: null,
      days: 4,
      settled: false,
    },
  ];

  const insertedComplaints = [];
  for (const spec of complaintSpecs) {
    const createdAt = daysAgo(spec.days);
    const [cmp] = await db
      .insert(complaints)
      .values({
        complaintNumber: spec.num,
        customerId: spec.cust.id,
        serviceAreaId: spec.area.id,
        acTypeId: spec.acType.id,
        acBrandId: spec.brand.id,
        serviceTypeId: spec.svc.id,
        addressSnapshot: spec.cust.defaultAddress ?? '',
        mobileSnapshot: spec.cust.mobile,
        description: spec.desc,
        preferredDate: dateStr(spec.days),
        preferredTime: '11:00 AM - 01:00 PM',
        baseCharge: spec.svc.customerCharge,
        additionalCharges: '0.00',
        partsCharge: '0.00',
        totalAmount: spec.svc.customerCharge,
        technicianAmount: spec.svc.technicianAmount,
        platformAmount: spec.svc.platformAmount,
        assignedTechnicianId: spec.tech?.id ?? null,
        paymentStatus: spec.payStatus,
        status: spec.status,
        customerConfirmed: spec.status === 'COMPLETED',
        commissionSettled: spec.settled,
        completedAt: spec.status === 'COMPLETED' ? createdAt : null,
        createdAt,
        updatedAt: createdAt,
      })
      .returning();

    insertedComplaints.push(cmp);

    await db.insert(complaintStatusHistory).values({
      complaintId: cmp.id,
      fromStatus: '',
      toStatus: 'NEW',
      changedByName: spec.cust.fullName,
      notes: 'Complaint registered by customer',
      createdAt,
    });

    if (spec.tech) {
      await db.insert(complaintStatusHistory).values({
        complaintId: cmp.id,
        fromStatus: 'NEW',
        toStatus: spec.status,
        changedByName: spec.tech.fullName,
        notes: `Current lifecycle status: ${spec.status.replace(/_/g, ' ')}`,
        createdAt,
      });
    }

    if (spec.payMode) {
      await db.insert(payments).values({
        paymentNumber: `PAY-${spec.num.slice(-6)}`,
        complaintId: cmp.id,
        customerId: spec.cust.id,
        technicianId: spec.tech?.id ?? null,
        amount: spec.svc.customerCharge,
        paymentMode: spec.payMode,
        transactionRef: spec.payMode === 'ONLINE' ? `rzp_test_${spec.num.slice(-6)}` : `CASH-${spec.num.slice(-6)}`,
        status: spec.payStatus === 'VERIFIED' ? 'VERIFIED' : 'SUCCESS',
        paidAt: createdAt,
        verifiedAt: spec.payStatus === 'VERIFIED' ? createdAt : null,
        createdAt,
      });
    }
  }

  // Ledger Transactions for seeded history
  await db.insert(walletTransactions).values([
    {
      transactionNumber: 'WTX-2026-00001',
      technicianId: techRows[0].id,
      walletId: walletRows[0].id,
      complaintId: insertedComplaints[0].id,
      transactionType: 'COMMISSION',
      creditAmount: '700.00',
      debitAmount: '0.00',
      previousBalance: '3500.00',
      newBalance: '4200.00',
      referenceNumber: 'ACR-2026-000001',
      remarks: 'Commission credited for AC Service',
      createdByName: 'System',
      createdAt: daysAgo(6),
    },
    {
      transactionNumber: 'WTX-2026-00002',
      technicianId: techRows[1].id,
      walletId: walletRows[1].id,
      complaintId: insertedComplaints[1].id,
      transactionType: 'COMMISSION',
      creditAmount: '1800.00',
      debitAmount: '0.00',
      previousBalance: '1200.00',
      newBalance: '3000.00',
      referenceNumber: 'ACR-2026-000002',
      remarks: 'Commission credited for Gas Filling',
      createdByName: 'System',
      createdAt: daysAgo(5),
    },
    {
      transactionNumber: 'WTX-2026-00003',
      technicianId: techRows[1].id,
      walletId: walletRows[1].id,
      complaintId: insertedComplaints[1].id,
      transactionType: 'PENALTY',
      creditAmount: '0.00',
      debitAmount: '150.00',
      previousBalance: '3000.00',
      newBalance: '2850.00',
      referenceNumber: 'PEN-2026-00001',
      remarks: 'Approved late arrival penalty',
      createdByName: 'Admin',
      createdAt: daysAgo(4),
    },
    {
      transactionNumber: 'WTX-2026-00004',
      technicianId: techRows[3].id,
      walletId: walletRows[3].id,
      complaintId: insertedComplaints[3].id,
      transactionType: 'CASH_COLLECTION',
      creditAmount: '0.00',
      debitAmount: '0.00',
      previousBalance: '1650.00',
      newBalance: '1650.00',
      referenceNumber: 'ACR-2026-000004',
      remarks: 'Cash collected ₹2,500 pending settlement',
      createdByName: 'Vikram Rathod',
      createdAt: daysAgo(2),
    },
  ]);

  // Sample Penalty
  await db.insert(technicianPenalties).values({
    penaltyNumber: 'PEN-2026-00001',
    technicianId: techRows[1].id,
    complaintId: insertedComplaints[1].id,
    penaltyRuleId: pRules[1].id,
    penaltyType: 'LATE_ARRIVAL',
    amount: '150.00',
    reason: 'Arrived 40 minutes after scheduled slot.',
    status: 'APPROVED',
    approvedAt: daysAgo(4),
  });

  // Sample Pending Cash Settlement
  await db.insert(cashSettlements).values([
    {
      settlementNumber: 'STL-2026-00001',
      technicianId: techRows[3].id,
      amount: '2500.00',
      paymentMode: 'UPI',
      referenceNumber: 'UPI982341209',
      status: 'PENDING',
      remarks: 'Cash collected for Gas Filling ACR-2026-000004',
    },
    {
      settlementNumber: 'STL-2026-00002',
      technicianId: techRows[0].id,
      amount: '1000.00',
      paymentMode: 'BANK_TRANSFER',
      referenceNumber: 'IMPS552001293',
      status: 'APPROVED',
      remarks: 'Daily cash settlement verified',
      approvedAt: daysAgo(1),
    },
  ]);

  // Sample Feedback
  await db.insert(customerFeedback).values([
    {
      complaintId: insertedComplaints[0].id,
      customerId: custRows[0].id,
      technicianId: techRows[0].id,
      rating: 5,
      technicianRating: 5,
      comments: 'Spotless foam cleaning, cooling improved immediately. Very polite technician.',
    },
    {
      complaintId: insertedComplaints[1].id,
      customerId: custRows[1].id,
      technicianId: techRows[1].id,
      rating: 4,
      technicianRating: 4,
      comments: 'Good leak check and gas refill work. Slightly late to arrive.',
    },
    {
      complaintId: insertedComplaints[2].id,
      customerId: custRows[2].id,
      technicianId: techRows[2].id,
      rating: 5,
      technicianRating: 5,
      comments: 'Fixed the inverter PCB error quickly on first visit.',
    },
  ]);

  // Notifications
  await db.insert(notifications).values([
    {
      recipientRole: 'ADMIN',
      eventType: 'COMPLAINT_ESCALATION',
      title: 'Manual Assignment Needed',
      message: 'Complaint ACR-2026-000008 (Gas Filling, CG Road) is waiting for technician assignment.',
      complaintId: insertedComplaints[7].id,
    },
    {
      recipientRole: 'ADMIN',
      eventType: 'PENDING_SETTLEMENT',
      title: 'Pending Cash Settlement',
      message: 'Vikram Rathod submitted ₹2,500 cash settlement (STL-2026-00001) for approval.',
    },
    {
      recipientRole: 'CUSTOMER',
      recipientCustomerId: custRows[1].id,
      eventType: 'TECHNICIAN_ON_THE_WAY',
      title: 'Technician On The Way',
      message: 'Kiran Desai is on the way for ACR-2026-000007.',
      complaintId: insertedComplaints[6].id,
    },
  ]);

  // Initial Audit Log
  await db.insert(auditLogs).values({
    username: 'System',
    action: 'DATABASE_SEED',
    module: 'SYSTEM',
    recordId: 'INITIAL',
    newValue: { services: 4, technicians: 5, customers: 5, complaints: 10 },
  });

  return { seeded: true, message: 'Seeded master data, pricing matrix, roles, technicians, customers, complaints, ledger, and feedback.' };
}
