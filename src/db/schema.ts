import {
  pgTable,
  serial,
  text,
  integer,
  numeric,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

// 1. Roles
export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  code: text('code').notNull().unique(),
  description: text('description').default(''),
  isSystem: boolean('is_system').default(false).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Permissions
export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  module: text('module').notNull(),
  screen: text('screen').notNull(),
  action: text('action').notNull(), // view, add, edit, delete, approve, export, payment_manage
  code: text('code').notNull().unique(),
  description: text('description').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Role Permissions
export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: serial('id').primaryKey(),
    roleId: integer('role_id')
      .references(() => roles.id, { onDelete: 'cascade' })
      .notNull(),
    permissionId: integer('permission_id')
      .references(() => permissions.id, { onDelete: 'cascade' })
      .notNull(),
    allowed: boolean('allowed').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('role_permissions_unique_idx').on(table.roleId, table.permissionId),
  ]
);

// 4. Users (linked to Firebase Auth UID)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default('User'),
  mobile: text('mobile').default(''),
  roleId: integer('role_id').references(() => roles.id),
  avatarUrl: text('avatar_url').default(''),
  isActive: boolean('is_active').default(true).notNull(),
  lastLoginAt: timestamp('last_login_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 5. Service Areas
export const serviceAreas = pgTable('service_areas', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  city: text('city').notNull(),
  state: text('state').notNull().default('Gujarat'),
  pincodePrefix: text('pincode_prefix').notNull().default(''),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. AC Brands
export const acBrands = pgTable('ac_brands', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  country: text('country').default(''),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. AC Types
export const acTypes = pgTable('ac_types', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').default(''),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. Service Types
export const serviceTypes = pgTable('service_types', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  code: text('code').notNull().unique(),
  customerCharge: numeric('customer_charge', { precision: 12, scale: 2 }).notNull(),
  technicianAmount: numeric('technician_amount', { precision: 12, scale: 2 }).notNull(),
  platformAmount: numeric('platform_amount', { precision: 12, scale: 2 }).notNull(),
  commissionType: text('commission_type').notNull().default('FIXED'), // FIXED | PERCENTAGE
  commissionValue: numeric('commission_value', { precision: 10, scale: 2 }).notNull().default('0'),
  estimatedMinutes: integer('estimated_minutes').default(60).notNull(),
  description: text('description').default(''),
  imageUrl: text('image_url').default(''),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 9. Spare Parts Master
export const spareParts = pgTable('spare_parts', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  sku: text('sku').notNull().unique(),
  category: text('category').notNull().default('General'),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
  stockQty: integer('stock_qty').default(0).notNull(),
  unit: text('unit').default('pcs').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. Customers
export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  customerCode: text('customer_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  mobile: text('mobile').notNull(),
  email: text('email').default(''),
  defaultAddress: text('default_address').default(''),
  serviceAreaId: integer('service_area_id').references(() => serviceAreas.id),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 11. Customer Addresses
export const customerAddresses = pgTable('customer_addresses', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull().default('Home'),
  addressLine: text('address_line').notNull(),
  landmark: text('landmark').default(''),
  city: text('city').notNull(),
  pincode: text('pincode').notNull(),
  serviceAreaId: integer('service_area_id').references(() => serviceAreas.id),
  latitude: numeric('latitude', { precision: 10, scale: 7 }),
  longitude: numeric('longitude', { precision: 10, scale: 7 }),
  isDefault: boolean('is_default').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 12. Technicians
export const technicians = pgTable('technicians', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  employeeCode: text('employee_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  mobile: text('mobile').notNull(),
  email: text('email').default(''),
  city: text('city').default(''),
  experienceYears: integer('experience_years').default(2).notNull(),
  isVerified: boolean('is_verified').default(true).notNull(),
  verificationStatus: text('verification_status').default('APPROVED').notNull(), // PENDING | APPROVED | REJECTED
  status: text('status').default('AVAILABLE').notNull(), // AVAILABLE | BUSY | OFFLINE | SUSPENDED
  workingHoursStart: text('working_hours_start').default('09:00').notNull(),
  workingHoursEnd: text('working_hours_end').default('20:00').notNull(),
  maxActiveJobs: integer('max_active_jobs').default(3).notNull(),
  currentLat: numeric('current_lat', { precision: 10, scale: 7 }),
  currentLng: numeric('current_lng', { precision: 10, scale: 7 }),
  avgRating: numeric('avg_rating', { precision: 3, scale: 2 }).default('5.00').notNull(),
  totalRatings: integer('total_ratings').default(0).notNull(),
  acceptedCount: integer('accepted_count').default(0).notNull(),
  rejectedCount: integer('rejected_count').default(0).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 13. Technician Skills
export const technicianSkills = pgTable(
  'technician_skills',
  {
    id: serial('id').primaryKey(),
    technicianId: integer('technician_id')
      .references(() => technicians.id, { onDelete: 'cascade' })
      .notNull(),
    serviceTypeId: integer('service_type_id')
      .references(() => serviceTypes.id, { onDelete: 'cascade' })
      .notNull(),
    skillLevel: text('skill_level').default('EXPERT').notNull(),
  },
  (table) => [
    uniqueIndex('tech_skill_unique_idx').on(table.technicianId, table.serviceTypeId),
  ]
);

// 14. Technician Service Areas
export const technicianServiceAreas = pgTable(
  'technician_service_areas',
  {
    id: serial('id').primaryKey(),
    technicianId: integer('technician_id')
      .references(() => technicians.id, { onDelete: 'cascade' })
      .notNull(),
    serviceAreaId: integer('service_area_id')
      .references(() => serviceAreas.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [
    uniqueIndex('tech_area_unique_idx').on(table.technicianId, table.serviceAreaId),
  ]
);

// 15. Technician Availability
export const technicianAvailability = pgTable('technician_availability', {
  id: serial('id').primaryKey(),
  technicianId: integer('technician_id')
    .references(() => technicians.id, { onDelete: 'cascade' })
    .notNull(),
  dayOfWeek: integer('day_of_week').notNull(), // 0-6
  startTime: text('start_time').notNull().default('09:00'),
  endTime: text('end_time').notNull().default('20:00'),
  isAvailable: boolean('is_available').default(true).notNull(),
});

// 16. Service Price Matrix
export const servicePriceMatrix = pgTable('service_price_matrix', {
  id: serial('id').primaryKey(),
  serviceTypeId: integer('service_type_id')
    .references(() => serviceTypes.id, { onDelete: 'cascade' })
    .notNull(),
  acTypeId: integer('ac_type_id').references(() => acTypes.id),
  serviceAreaId: integer('service_area_id').references(() => serviceAreas.id),
  customerCharge: numeric('customer_charge', { precision: 12, scale: 2 }).notNull(),
  technicianAmount: numeric('technician_amount', { precision: 12, scale: 2 }).notNull(),
  platformAmount: numeric('platform_amount', { precision: 12, scale: 2 }).notNull(),
  effectiveFrom: timestamp('effective_from').defaultNow().notNull(),
  isActive: boolean('is_active').default(true).notNull(),
});

// 17. Commission Rules
export const commissionRules = pgTable('commission_rules', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  scope: text('scope').notNull().default('SERVICE'), // SERVICE | TECHNICIAN | AREA
  serviceTypeId: integer('service_type_id').references(() => serviceTypes.id),
  technicianId: integer('technician_id').references(() => technicians.id),
  serviceAreaId: integer('service_area_id').references(() => serviceAreas.id),
  calcType: text('calc_type').notNull().default('FIXED'), // FIXED | PERCENTAGE
  technicianValue: numeric('technician_value', { precision: 12, scale: 2 }).notNull(),
  priority: integer('priority').default(1).notNull(),
  effectiveFrom: timestamp('effective_from').defaultNow().notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 18. Penalty Master Rules
export const penaltyRules = pgTable('penalty_rules', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  penaltyType: text('penalty_type').notNull(), // REJECTION | LATE_ARRIVAL | CUSTOMER_COMPLAINT | CANCELLATION | SETTLEMENT_DELAY | MANUAL
  calcType: text('calc_type').notNull().default('FIXED'), // FIXED | PERCENTAGE
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  requiresApproval: boolean('requires_approval').default(true).notNull(),
  conditionNotes: text('condition_notes').default(''),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 19. Complaints
export const complaints = pgTable(
  'complaints',
  {
    id: serial('id').primaryKey(),
    complaintNumber: text('complaint_number').notNull().unique(), // ACR-2026-000001
    customerId: integer('customer_id')
      .references(() => customers.id)
      .notNull(),
    addressId: integer('address_id').references(() => customerAddresses.id),
    serviceAreaId: integer('service_area_id').references(() => serviceAreas.id),
    acTypeId: integer('ac_type_id')
      .references(() => acTypes.id)
      .notNull(),
    acBrandId: integer('ac_brand_id')
      .references(() => acBrands.id)
      .notNull(),
    serviceTypeId: integer('service_type_id')
      .references(() => serviceTypes.id)
      .notNull(),
    addressSnapshot: text('address_snapshot').notNull(),
    mobileSnapshot: text('mobile_snapshot').notNull(),
    description: text('description').notNull(),
    remarks: text('remarks').default(''),
    preferredDate: text('preferred_date').notNull(),
    preferredTime: text('preferred_time').notNull(),
    // Immutable financial snapshot captured at creation
    baseCharge: numeric('base_charge', { precision: 12, scale: 2 }).notNull(),
    additionalCharges: numeric('additional_charges', { precision: 12, scale: 2 })
      .default('0.00')
      .notNull(),
    partsCharge: numeric('parts_charge', { precision: 12, scale: 2 })
      .default('0.00')
      .notNull(),
    totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
    technicianAmount: numeric('technician_amount', { precision: 12, scale: 2 }).notNull(),
    platformAmount: numeric('platform_amount', { precision: 12, scale: 2 }).notNull(),
    assignedTechnicianId: integer('assigned_technician_id').references(() => technicians.id),
    paymentStatus: text('payment_status').default('PENDING').notNull(), // PENDING | PARTIAL | PAID | VERIFIED | REFUNDED
    status: text('status').default('NEW').notNull(),
    // NEW | PENDING_ASSIGNMENT | TECHNICIAN_ASSIGNED | TECHNICIAN_ACCEPTED | TECHNICIAN_ON_THE_WAY | TECHNICIAN_ARRIVED | WORK_STARTED | WORK_COMPLETED | PAYMENT_PENDING | COMPLETED | CANCELLED | REJECTED
    customerConfirmed: boolean('customer_confirmed').default(false).notNull(),
    cancellationReason: text('cancellation_reason').default(''),
    commissionSettled: boolean('commission_settled').default(false).notNull(),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('complaints_status_idx').on(table.status),
    index('complaints_customer_idx').on(table.customerId),
    index('complaints_tech_idx').on(table.assignedTechnicianId),
    index('complaints_created_idx').on(table.createdAt),
  ]
);

// 20. Complaint Status History
export const complaintStatusHistory = pgTable('complaint_status_history', {
  id: serial('id').primaryKey(),
  complaintId: integer('complaint_id')
    .references(() => complaints.id, { onDelete: 'cascade' })
    .notNull(),
  fromStatus: text('from_status').default(''),
  toStatus: text('to_status').notNull(),
  changedByUserId: integer('changed_by_user_id').references(() => users.id),
  changedByName: text('changed_by_name').notNull().default('System'),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 21. Technician Assignments
export const technicianAssignments = pgTable('technician_assignments', {
  id: serial('id').primaryKey(),
  complaintId: integer('complaint_id')
    .references(() => complaints.id, { onDelete: 'cascade' })
    .notNull(),
  technicianId: integer('technician_id')
    .references(() => technicians.id)
    .notNull(),
  assignmentType: text('assignment_type').default('AUTO').notNull(), // AUTO | MANUAL
  score: numeric('score', { precision: 8, scale: 2 }).default('0').notNull(),
  status: text('status').default('PENDING').notNull(), // PENDING | ACCEPTED | REJECTED | TIMEOUT | SUPERSEDED
  attemptNumber: integer('attempt_number').default(1).notNull(),
  expiresAt: timestamp('expires_at'),
  respondedAt: timestamp('responded_at'),
  rejectionReason: text('rejection_reason').default(''),
  assignedByUserId: integer('assigned_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 22. Complaint Attachments
export const complaintAttachments = pgTable('complaint_attachments', {
  id: serial('id').primaryKey(),
  complaintId: integer('complaint_id')
    .references(() => complaints.id, { onDelete: 'cascade' })
    .notNull(),
  attachmentType: text('attachment_type').default('COMPLAINT').notNull(), // COMPLAINT | BEFORE | AFTER | DOCUMENT
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull().default('image/jpeg'),
  dataUrl: text('data_url').notNull(), // validated image data URL or storage path
  uploadedByName: text('uploaded_by_name').default('User').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 23. Complaint Work Details
export const complaintWorkDetails = pgTable('complaint_work_details', {
  id: serial('id').primaryKey(),
  complaintId: integer('complaint_id')
    .references(() => complaints.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  technicianId: integer('technician_id').references(() => technicians.id),
  diagnosis: text('diagnosis').default('').notNull(),
  workPerformed: text('work_performed').default('').notNull(),
  serviceRemarks: text('service_remarks').default(''),
  additionalCharges: numeric('additional_charges', { precision: 12, scale: 2 })
    .default('0.00')
    .notNull(),
  additionalChargeReason: text('additional_charge_reason').default(''),
  startedAt: timestamp('started_at'),
  completedAt: timestamp('completed_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 24. Complaint Spare Parts Used
export const complaintParts = pgTable('complaint_parts', {
  id: serial('id').primaryKey(),
  complaintId: integer('complaint_id')
    .references(() => complaints.id, { onDelete: 'cascade' })
    .notNull(),
  sparePartId: integer('spare_part_id')
    .references(() => spareParts.id)
    .notNull(),
  partName: text('part_name').notNull(),
  quantity: integer('quantity').default(1).notNull(),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
  totalPrice: numeric('total_price', { precision: 12, scale: 2 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 25. Payments
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  paymentNumber: text('payment_number').notNull().unique(),
  complaintId: integer('complaint_id')
    .references(() => complaints.id)
    .notNull(),
  customerId: integer('customer_id')
    .references(() => customers.id)
    .notNull(),
  technicianId: integer('technician_id').references(() => technicians.id),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  paymentMode: text('payment_mode').notNull(), // ONLINE | CASH | UPI | CARD | BANK_TRANSFER
  gatewayOrderId: text('gateway_order_id').default(''),
  transactionRef: text('transaction_ref').default(''),
  idempotencyKey: text('idempotency_key').unique(),
  status: text('status').default('PENDING').notNull(), // PENDING | SUCCESS | FAILED | VERIFIED | REJECTED | REFUNDED
  verifiedByUserId: integer('verified_by_user_id').references(() => users.id),
  verifiedAt: timestamp('verified_at'),
  remarks: text('remarks').default(''),
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 26. Payment Webhooks
export const paymentWebhooks = pgTable('payment_webhooks', {
  id: serial('id').primaryKey(),
  provider: text('provider').notNull().default('RAZORPAY'),
  eventId: text('event_id').notNull().unique(),
  eventType: text('event_type').notNull(),
  payload: jsonb('payload').notNull(),
  signatureValid: boolean('signature_valid').default(false).notNull(),
  processed: boolean('processed').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 27. Refunds
export const refunds = pgTable('refunds', {
  id: serial('id').primaryKey(),
  paymentId: integer('payment_id')
    .references(() => payments.id)
    .notNull(),
  complaintId: integer('complaint_id')
    .references(() => complaints.id)
    .notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  reason: text('reason').notNull(),
  status: text('status').default('PROCESSED').notNull(), // PENDING | PROCESSED | FAILED
  refundRef: text('refund_ref').notNull(),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 28. Technician Wallets
export const technicianWallets = pgTable('technician_wallets', {
  id: serial('id').primaryKey(),
  technicianId: integer('technician_id')
    .references(() => technicians.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  openingBalance: numeric('opening_balance', { precision: 14, scale: 2 })
    .default('0.00')
    .notNull(),
  currentBalance: numeric('current_balance', { precision: 14, scale: 2 })
    .default('0.00')
    .notNull(),
  totalCredit: numeric('total_credit', { precision: 14, scale: 2 })
    .default('0.00')
    .notNull(),
  totalDebit: numeric('total_debit', { precision: 14, scale: 2 })
    .default('0.00')
    .notNull(),
  totalCommission: numeric('total_commission', { precision: 14, scale: 2 })
    .default('0.00')
    .notNull(),
  totalPenalties: numeric('total_penalties', { precision: 14, scale: 2 })
    .default('0.00')
    .notNull(),
  cashInHand: numeric('cash_in_hand', { precision: 14, scale: 2 })
    .default('0.00')
    .notNull(),
  onlineCollected: numeric('online_collected', { precision: 14, scale: 2 })
    .default('0.00')
    .notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 29. Wallet Transactions (Immutable double-entry ledger)
export const walletTransactions = pgTable(
  'wallet_transactions',
  {
    id: serial('id').primaryKey(),
    transactionNumber: text('transaction_number').notNull().unique(),
    technicianId: integer('technician_id')
      .references(() => technicians.id)
      .notNull(),
    walletId: integer('wallet_id')
      .references(() => technicianWallets.id)
      .notNull(),
    complaintId: integer('complaint_id').references(() => complaints.id),
    transactionType: text('transaction_type').notNull(),
    // CREDIT | DEBIT | COMMISSION | PENALTY | CASH_COLLECTION | CASH_SETTLEMENT | REFUND | MANUAL_ADJUSTMENT
    creditAmount: numeric('credit_amount', { precision: 14, scale: 2 })
      .default('0.00')
      .notNull(),
    debitAmount: numeric('debit_amount', { precision: 14, scale: 2 })
      .default('0.00')
      .notNull(),
    previousBalance: numeric('previous_balance', { precision: 14, scale: 2 }).notNull(),
    newBalance: numeric('new_balance', { precision: 14, scale: 2 }).notNull(),
    referenceNumber: text('reference_number').default(''),
    idempotencyKey: text('idempotency_key').unique(),
    remarks: text('remarks').default(''),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdByName: text('created_by_name').default('System').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('wallet_tx_tech_idx').on(table.technicianId),
    index('wallet_tx_created_idx').on(table.createdAt),
  ]
);

// 30. Technician Penalties
export const technicianPenalties = pgTable('technician_penalties', {
  id: serial('id').primaryKey(),
  penaltyNumber: text('penalty_number').notNull().unique(),
  technicianId: integer('technician_id')
    .references(() => technicians.id)
    .notNull(),
  complaintId: integer('complaint_id').references(() => complaints.id),
  penaltyRuleId: integer('penalty_rule_id').references(() => penaltyRules.id),
  penaltyType: text('penalty_type').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  reason: text('reason').notNull(),
  status: text('status').default('PENDING').notNull(), // PENDING | APPROVED | REVERSED | REJECTED
  walletTransactionId: integer('wallet_transaction_id').references(() => walletTransactions.id),
  approvedByUserId: integer('approved_by_user_id').references(() => users.id),
  approvedAt: timestamp('approved_at'),
  reversalReason: text('reversal_reason').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 31. Cash Settlements
export const cashSettlements = pgTable('cash_settlements', {
  id: serial('id').primaryKey(),
  settlementNumber: text('settlement_number').notNull().unique(),
  technicianId: integer('technician_id')
    .references(() => technicians.id)
    .notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  paymentMode: text('payment_mode').default('BANK_TRANSFER').notNull(),
  referenceNumber: text('reference_number').default(''),
  status: text('status').default('PENDING').notNull(), // PENDING | APPROVED | REJECTED
  remarks: text('remarks').default(''),
  approvedByUserId: integer('approved_by_user_id').references(() => users.id),
  approvedAt: timestamp('approved_at'),
  walletTransactionId: integer('wallet_transaction_id').references(() => walletTransactions.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 32. Customer Feedback
export const customerFeedback = pgTable('customer_feedback', {
  id: serial('id').primaryKey(),
  complaintId: integer('complaint_id')
    .references(() => complaints.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  customerId: integer('customer_id')
    .references(() => customers.id)
    .notNull(),
  technicianId: integer('technician_id')
    .references(() => technicians.id)
    .notNull(),
  rating: integer('rating').notNull(), // 1-5
  technicianRating: integer('technician_rating').notNull(), // 1-5
  comments: text('comments').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 33. Notifications
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  recipientRole: text('recipient_role').notNull(), // ADMIN | CUSTOMER | TECHNICIAN
  recipientUserId: integer('recipient_user_id').references(() => users.id),
  recipientCustomerId: integer('recipient_customer_id').references(() => customers.id),
  recipientTechnicianId: integer('recipient_technician_id').references(() => technicians.id),
  channel: text('channel').default('IN_APP').notNull(), // IN_APP | PUSH | EMAIL | SMS | WHATSAPP
  eventType: text('event_type').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  complaintId: integer('complaint_id').references(() => complaints.id),
  isRead: boolean('is_read').default(false).notNull(),
  deliveryStatus: text('delivery_status').default('DELIVERED').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 34. Notification Preferences
export const notificationPreferences = pgTable('notification_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  pushEnabled: boolean('push_enabled').default(true).notNull(),
  emailEnabled: boolean('email_enabled').default(true).notNull(),
  smsEnabled: boolean('sms_enabled').default(false).notNull(),
  whatsappEnabled: boolean('whatsapp_enabled').default(false).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 35. Audit Logs (append-only)
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id),
    username: text('username').notNull(),
    action: text('action').notNull(),
    module: text('module').notNull(),
    recordId: text('record_id').default(''),
    oldValue: jsonb('old_value'),
    newValue: jsonb('new_value'),
    ipAddress: text('ip_address').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_module_idx').on(table.module),
    index('audit_logs_created_idx').on(table.createdAt),
  ]
);

// 36. Application Settings
export const applicationSettings = pgTable('application_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  category: text('category').default('GENERAL').notNull(),
  description: text('description').default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
