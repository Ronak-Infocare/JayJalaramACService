export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'AeroCool — A.C. Repairing Management System API',
    version: '1.0.0',
    description:
      'Centralized REST API powering the Admin ERP, Customer Web/Mobile App, and Technician Web/Mobile App. All protected routes require a verified Firebase Auth ID token (`Authorization: Bearer <idToken>`) and enforce server-side RBAC permissions.',
  },
  servers: [{ url: '/api', description: 'API Base Path' }],
  tags: [
    { name: 'System', description: 'Health check and database initialization' },
    { name: 'Auth & Profile', description: 'Token verification, profile sync, and user addresses' },
    { name: 'Dashboard & Reports', description: 'Live PostgreSQL KPIs, analytics, summary JSON, and CSV exports' },
    { name: 'Catalog & Masters', description: 'Service types, pricing, AC brands/types, spare parts, areas, commission & penalty rules' },
    { name: 'Complaints & Dispatch', description: 'Full complaint lifecycle, auto/manual assignment, timeouts, work details, photos, invoices, and feedback' },
    { name: 'Customers & Technicians', description: 'Customer CRM, technician roster, skills/areas, free technicians, and technician KPI dashboard' },
    { name: 'Payments & Webhooks', description: 'Online/cash payment recording, server verification, refunds, and Razorpay HMAC webhooks' },
    { name: 'Wallets, Penalties & Settlements', description: 'Immutable double-entry ledger, manual adjustments, penalty debit/reversal, and cash settlement approval' },
    { name: 'Roles, Notifications & Audit', description: 'Dynamic RBAC permission matrix, notification engine & preferences, append-only audit trail, and settings' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Firebase Auth ID token obtained via user.getIdToken()',
      },
    },
    schemas: {
      CreateComplaintRequest: {
        type: 'object',
        required: ['acTypeId', 'acBrandId', 'serviceTypeId', 'addressSnapshot', 'mobileSnapshot', 'description', 'preferredDate', 'preferredTime'],
        properties: {
          serviceTypeId: { type: 'integer', example: 1 },
          acTypeId: { type: 'integer', example: 1 },
          acBrandId: { type: 'integer', example: 1 },
          serviceAreaId: { type: 'integer', nullable: true, example: 1 },
          mobileSnapshot: { type: 'string', example: '9876543210' },
          addressSnapshot: { type: 'string', example: '402 Meridian Tower, SG Highway, Ahmedabad' },
          description: { type: 'string', example: 'Split AC not cooling, needs foam-jet service' },
          preferredDate: { type: 'string', example: '2026-12-26' },
          preferredTime: { type: 'string', example: '11:00 AM - 01:00 PM' },
          autoAssign: { type: 'boolean', example: true },
        },
      },
      RecordPaymentRequest: {
        type: 'object',
        required: ['complaintId', 'paymentMode', 'amount'],
        properties: {
          complaintId: { type: 'integer', example: 1 },
          paymentMode: { type: 'string', enum: ['ONLINE', 'CASH', 'UPI', 'CARD', 'BANK_TRANSFER'] },
          amount: { type: 'number', example: 1000 },
          transactionRef: { type: 'string', example: 'UPI982341209' },
          idempotencyKey: { type: 'string', example: 'PAY-CMP1-001' },
        },
      },
      WalletAdjustmentRequest: {
        type: 'object',
        required: ['type', 'amount', 'remarks'],
        properties: {
          type: { type: 'string', enum: ['CREDIT', 'DEBIT'] },
          amount: { type: 'number', example: 250 },
          remarks: { type: 'string', example: 'Incentive bonus for peak weekend response' },
        },
      },
      CreatePenaltyRequest: {
        type: 'object',
        required: ['technicianId', 'penaltyType', 'amount', 'reason'],
        properties: {
          technicianId: { type: 'integer', example: 2 },
          complaintId: { type: 'integer', nullable: true, example: 2 },
          penaltyType: { type: 'string', enum: ['REJECTION', 'LATE_ARRIVAL', 'CUSTOMER_COMPLAINT', 'CANCELLATION', 'SETTLEMENT_DELAY', 'MANUAL'] },
          amount: { type: 'number', example: 150 },
          reason: { type: 'string', example: 'Arrived 40 minutes after slot window' },
          autoApprove: { type: 'boolean', example: false },
        },
      },
      CashSettlementRequest: {
        type: 'object',
        required: ['technicianId', 'amount', 'paymentMode', 'referenceNumber'],
        properties: {
          technicianId: { type: 'integer', example: 4 },
          amount: { type: 'number', example: 2500 },
          paymentMode: { type: 'string', enum: ['UPI', 'BANK_TRANSFER', 'CASH_DEPOSIT'] },
          referenceNumber: { type: 'string', example: 'IMPS552001293' },
          remarks: { type: 'string', example: 'Daily cash collection settlement' },
        },
      },
      FeedbackRequest: {
        type: 'object',
        required: ['rating', 'technicianRating'],
        properties: {
          rating: { type: 'integer', minimum: 1, maximum: 5, example: 5 },
          technicianRating: { type: 'integer', minimum: 1, maximum: 5, example: 5 },
          comments: { type: 'string', example: 'Fast and clean service.' },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          error: { type: 'string' },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'API health check',
        security: [],
        responses: { '200': { description: 'Service healthy' } },
      },
    },
    '/admin/seed': {
      post: {
        tags: ['System'],
        summary: 'Run idempotent database seed (Admin only)',
        responses: { '200': { description: 'Seed status' }, '403': { description: 'Forbidden' } },
      },
    },
    '/me': {
      get: {
        tags: ['Auth & Profile'],
        summary: 'Get authenticated user profile, role, and granted permissions',
        responses: { '200': { description: 'User profile object' }, '401': { description: 'Unauthorized' } },
      },
    },
    '/me/profile': {
      put: {
        tags: ['Auth & Profile'],
        summary: 'Update current user and linked customer profile',
        responses: { '200': { description: 'Profile updated' } },
      },
    },
    '/auth/verify-token': {
      post: {
        tags: ['Auth & Profile'],
        summary: 'Verify Firebase ID token for Flutter mobile handshake',
        responses: { '200': { description: 'Token verified and user synced' }, '401': { description: 'Invalid token' } },
      },
    },
    '/my-addresses': {
      get: { tags: ['Auth & Profile'], summary: 'List customer saved addresses', responses: { '200': { description: 'Addresses array' } } },
      post: { tags: ['Auth & Profile'], summary: 'Add new customer address', responses: { '201': { description: 'Address created' } } },
    },
    '/my-addresses/{id}': {
      delete: { tags: ['Auth & Profile'], summary: 'Delete a customer saved address', responses: { '200': { description: 'Deleted' } } },
    },
    '/public/catalog': {
      get: {
        tags: ['Catalog & Masters'],
        summary: 'Public read-only catalog (services, AC brands, AC types, service areas, spare parts)',
        security: [],
        responses: { '200': { description: 'Catalog payload' } },
      },
    },
    '/service-types': {
      get: { tags: ['Catalog & Masters'], summary: 'List all service types with pricing & commissions', responses: { '200': { description: 'List returned' } } },
      post: { tags: ['Catalog & Masters'], summary: 'Create service type (MASTERS:ADD)', responses: { '201': { description: 'Created' } } },
    },
    '/service-types/{id}': {
      put: { tags: ['Catalog & Masters'], summary: 'Update service pricing (MASTERS:EDIT)', responses: { '200': { description: 'Updated' } } },
    },
    '/ac-brands': {
      get: { tags: ['Catalog & Masters'], summary: 'List AC brands', responses: { '200': { description: 'Brands array' } } },
      post: { tags: ['Catalog & Masters'], summary: 'Create AC brand', responses: { '201': { description: 'Created' } } },
    },
    '/ac-types': {
      get: { tags: ['Catalog & Masters'], summary: 'List AC types', responses: { '200': { description: 'AC types array' } } },
      post: { tags: ['Catalog & Masters'], summary: 'Create AC type', responses: { '201': { description: 'Created' } } },
    },
    '/service-areas': {
      get: { tags: ['Catalog & Masters'], summary: 'List service areas', responses: { '200': { description: 'Areas array' } } },
      post: { tags: ['Catalog & Masters'], summary: 'Create service area', responses: { '201': { description: 'Created' } } },
    },
    '/spare-parts': {
      get: { tags: ['Catalog & Masters'], summary: 'List spare parts master', responses: { '200': { description: 'Parts array' } } },
      post: { tags: ['Catalog & Masters'], summary: 'Create spare part', responses: { '201': { description: 'Created' } } },
    },
    '/commission-rules': {
      get: { tags: ['Catalog & Masters'], summary: 'List commission override rules', responses: { '200': { description: 'Rules array' } } },
      post: { tags: ['Catalog & Masters'], summary: 'Create commission rule', responses: { '201': { description: 'Created' } } },
    },
    '/penalty-rules': {
      get: { tags: ['Catalog & Masters'], summary: 'List penalty master rules', responses: { '200': { description: 'Rules array' } } },
      post: { tags: ['Catalog & Masters'], summary: 'Create penalty rule', responses: { '201': { description: 'Created' } } },
    },
    '/dashboard': {
      get: {
        tags: ['Dashboard & Reports'],
        summary: 'Get real PostgreSQL KPIs and chart series filtered by date range',
        parameters: [
          { name: 'range', in: 'query', schema: { type: 'string', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'all', 'custom'] } },
          { name: 'start', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'end', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { '200': { description: 'KPIs & charts' } },
      },
    },
    '/reports/summary': {
      get: { tags: ['Dashboard & Reports'], summary: 'Summary JSON report by service and payments', responses: { '200': { description: 'Report JSON' } } },
    },
    '/reports/export/{reportType}': {
      get: {
        tags: ['Dashboard & Reports'],
        summary: 'Export CSV report (complaints, payments, or wallet-ledger)',
        parameters: [{ name: 'reportType', in: 'path', required: true, schema: { type: 'string', enum: ['complaints', 'payments', 'wallet-ledger'] } }],
        responses: { '200': { description: 'text/csv download' } },
      },
    },
    '/complaints': {
      get: {
        tags: ['Complaints & Dispatch'],
        summary: 'List complaints with filtering & pagination',
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'scope', in: 'query', schema: { type: 'string', enum: ['customer', 'technician'] } },
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
        ],
        responses: { '200': { description: 'Paginated complaints list' } },
      },
      post: {
        tags: ['Complaints & Dispatch'],
        summary: 'Create complaint with unique ACR-YYYY-XXXXXX number & optional auto-assignment',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateComplaintRequest' } } } },
        responses: { '201': { description: 'Complaint created' } },
      },
    },
    '/complaints/process-timeouts': {
      post: {
        tags: ['Complaints & Dispatch'],
        summary: 'Sweep expired PENDING assignments, retry auto-assignment or escalate to Admin',
        responses: { '200': { description: 'Timeout processing summary' } },
      },
    },
    '/complaints/{id}': {
      get: { tags: ['Complaints & Dispatch'], summary: 'Get full complaint detail with timeline, assignments, work details, parts, photos, payments & feedback', responses: { '200': { description: 'Complaint detail' } } },
    },
    '/complaints/{id}/invoice': {
      get: { tags: ['Complaints & Dispatch'], summary: 'Get structured JSON tax invoice / receipt', responses: { '200': { description: 'Invoice JSON' } } },
    },
    '/complaints/{id}/assign': {
      post: { tags: ['Complaints & Dispatch'], summary: 'Auto-assign or manually assign technician', responses: { '200': { description: 'Assignment outcome' } } },
    },
    '/complaints/{id}/respond': {
      post: { tags: ['Complaints & Dispatch'], summary: 'Technician accepts or rejects job request', responses: { '200': { description: 'Decision applied' } } },
    },
    '/complaints/{id}/status': {
      post: { tags: ['Complaints & Dispatch'], summary: 'Update lifecycle status (ON_THE_WAY, ARRIVED, WORK_STARTED, WORK_COMPLETED, COMPLETED)', responses: { '200': { description: 'Updated status' } } },
    },
    '/complaints/{id}/work-details': {
      post: { tags: ['Complaints & Dispatch'], summary: 'Save diagnosis, work performed, additional charges, and spare parts used', responses: { '200': { description: 'Saved' } } },
    },
    '/complaints/{id}/attachments': {
      post: { tags: ['Complaints & Dispatch'], summary: 'Upload complaint/before/after photo attachment (JPEG/PNG/WebP)', responses: { '201': { description: 'Attachment saved' } } },
    },
    '/complaints/{id}/confirm': {
      post: { tags: ['Complaints & Dispatch'], summary: 'Customer confirms work completion', responses: { '200': { description: 'Confirmed' } } },
    },
    '/complaints/{id}/cancel': {
      post: { tags: ['Complaints & Dispatch'], summary: 'Cancel complaint per cancellation policy', responses: { '200': { description: 'Cancelled' } } },
    },
    '/complaints/{id}/feedback': {
      post: {
        tags: ['Complaints & Dispatch'],
        summary: 'Submit 1-5 star customer rating & feedback (duplicate-protected)',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/FeedbackRequest' } } } },
        responses: { '201': { description: 'Feedback saved & technician average updated' }, '409': { description: 'Already submitted' } },
      },
    },
    '/customers': {
      get: { tags: ['Customers & Technicians'], summary: 'List customers', responses: { '200': { description: 'Customers array' } } },
      post: { tags: ['Customers & Technicians'], summary: 'Create customer', responses: { '201': { description: 'Created' } } },
    },
    '/customers/{id}': {
      put: { tags: ['Customers & Technicians'], summary: 'Update customer details', responses: { '200': { description: 'Updated' } } },
    },
    '/technicians': {
      get: { tags: ['Customers & Technicians'], summary: 'List technicians with workload, free status, wallet & rating', responses: { '200': { description: 'Technicians array' } } },
      post: { tags: ['Customers & Technicians'], summary: 'Create technician', responses: { '201': { description: 'Created' } } },
    },
    '/technicians/{id}': {
      patch: { tags: ['Customers & Technicians'], summary: 'Approve verification or toggle availability status', responses: { '200': { description: 'Updated' } } },
    },
    '/technicians/{id}/skills-areas': {
      put: { tags: ['Customers & Technicians'], summary: 'Update technician skills and assigned service areas', responses: { '200': { description: 'Updated' } } },
    },
    '/technicians/{id}/dashboard': {
      get: { tags: ['Customers & Technicians'], summary: 'Get dedicated technician operational & wallet KPIs', responses: { '200': { description: 'Technician dashboard KPIs' } } },
    },
    '/payments': {
      get: { tags: ['Payments & Webhooks'], summary: 'List payments (scoped by role)', responses: { '200': { description: 'Payments array' } } },
    },
    '/payments/{id}': {
      get: { tags: ['Payments & Webhooks'], summary: 'Get payment details', responses: { '200': { description: 'Payment record' } } },
    },
    '/payments/record': {
      post: {
        tags: ['Payments & Webhooks'],
        summary: 'Record cash or online payment (idempotent; online starts PENDING until verified)',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/RecordPaymentRequest' } } } },
        responses: { '201': { description: 'Payment recorded' } },
      },
    },
    '/payments/{id}/verify': {
      post: { tags: ['Payments & Webhooks'], summary: 'Admin verifies/rejects payment & atomically credits technician commission once', responses: { '200': { description: 'Decision saved' } } },
    },
    '/payments/{id}/refund': {
      post: { tags: ['Payments & Webhooks'], summary: 'Process refund record', responses: { '201': { description: 'Refund created' } } },
    },
    '/payments/webhooks': {
      get: { tags: ['Payments & Webhooks'], summary: 'View incoming payment webhook audit log', responses: { '200': { description: 'Webhooks array' } } },
    },
    '/webhooks/razorpay': {
      post: { tags: ['Payments & Webhooks'], summary: 'Razorpay HMAC-SHA256 webhook receiver', security: [], responses: { '200': { description: 'Verified' }, '401': { description: 'Invalid signature' } } },
    },
    '/refunds': {
      get: { tags: ['Payments & Webhooks'], summary: 'List processed refunds', responses: { '200': { description: 'Refunds array' } } },
    },
    '/wallets': {
      get: { tags: ['Wallets, Penalties & Settlements'], summary: 'List all technician wallets', responses: { '200': { description: 'Wallets array' } } },
    },
    '/wallets/{techId}/transactions': {
      get: { tags: ['Wallets, Penalties & Settlements'], summary: 'Get immutable double-entry ledger history', responses: { '200': { description: 'Transactions array' } } },
    },
    '/wallets/{techId}/adjust': {
      post: {
        tags: ['Wallets, Penalties & Settlements'],
        summary: 'Post approved manual credit/debit ledger adjustment',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/WalletAdjustmentRequest' } } } },
        responses: { '201': { description: 'Ledger entry posted' } },
      },
    },
    '/penalties': {
      get: { tags: ['Wallets, Penalties & Settlements'], summary: 'List technician penalties', responses: { '200': { description: 'Penalties array' } } },
      post: {
        tags: ['Wallets, Penalties & Settlements'],
        summary: 'Create technician penalty',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CreatePenaltyRequest' } } } },
        responses: { '201': { description: 'Created' } },
      },
    },
    '/penalties/{id}/approve': {
      post: { tags: ['Wallets, Penalties & Settlements'], summary: 'Approve penalty & automatically debit technician wallet', responses: { '200': { description: 'Approved & debited' } } },
    },
    '/penalties/{id}/reverse': {
      post: { tags: ['Wallets, Penalties & Settlements'], summary: 'Reverse approved penalty & credit refund to wallet', responses: { '200': { description: 'Reversed & refunded' } } },
    },
    '/settlements': {
      get: { tags: ['Wallets, Penalties & Settlements'], summary: 'List cash settlements', responses: { '200': { description: 'Settlements array' } } },
      post: {
        tags: ['Wallets, Penalties & Settlements'],
        summary: 'Submit cash collection settlement request',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CashSettlementRequest' } } } },
        responses: { '201': { description: 'Submitted' } },
      },
    },
    '/settlements/{id}/approve': {
      post: { tags: ['Wallets, Penalties & Settlements'], summary: 'Approve cash settlement & reduce technician cash-in-hand', responses: { '200': { description: 'Approved' } } },
    },
    '/settlements/{id}/reject': {
      post: { tags: ['Wallets, Penalties & Settlements'], summary: 'Reject cash settlement request', responses: { '200': { description: 'Rejected' } } },
    },
    '/users': {
      get: { tags: ['Roles, Notifications & Audit'], summary: 'List system users', responses: { '200': { description: 'Users array' } } },
    },
    '/users/{id}': {
      patch: { tags: ['Roles, Notifications & Audit'], summary: 'Update user role or active status', responses: { '200': { description: 'Updated' } } },
    },
    '/roles': {
      post: { tags: ['Roles, Notifications & Audit'], summary: 'Create custom role', responses: { '201': { description: 'Role created' } } },
    },
    '/roles/matrix': {
      get: { tags: ['Roles, Notifications & Audit'], summary: 'Get roles, permissions, and current matrix grants', responses: { '200': { description: 'Matrix payload' } } },
    },
    '/roles/{id}/permissions': {
      put: { tags: ['Roles, Notifications & Audit'], summary: 'Replace permissions granted to a role', responses: { '200': { description: 'Matrix updated' } } },
    },
    '/feedback': {
      get: { tags: ['Roles, Notifications & Audit'], summary: 'List customer feedback records', responses: { '200': { description: 'Feedback array' } } },
    },
    '/notifications': {
      get: { tags: ['Roles, Notifications & Audit'], summary: 'List notifications by recipient role', responses: { '200': { description: 'Notifications array' } } },
    },
    '/notifications/{id}/read': {
      post: { tags: ['Roles, Notifications & Audit'], summary: 'Mark single notification read', responses: { '200': { description: 'Marked read' } } },
    },
    '/notifications/mark-all-read': {
      post: { tags: ['Roles, Notifications & Audit'], summary: 'Mark all notifications for role as read', responses: { '200': { description: 'Marked read' } } },
    },
    '/notifications/preferences': {
      get: { tags: ['Roles, Notifications & Audit'], summary: 'Get notification channel preferences', responses: { '200': { description: 'Preferences' } } },
      put: { tags: ['Roles, Notifications & Audit'], summary: 'Update notification channel preferences', responses: { '200': { description: 'Saved' } } },
    },
    '/audit-logs': {
      get: { tags: ['Roles, Notifications & Audit'], summary: 'Read-only append-only audit logs', responses: { '200': { description: 'Logs array' } } },
    },
    '/settings': {
      get: { tags: ['Roles, Notifications & Audit'], summary: 'List application settings', responses: { '200': { description: 'Settings array' } } },
      put: { tags: ['Roles, Notifications & Audit'], summary: 'Batch update application settings', responses: { '200': { description: 'Updated' } } },
    },
  },
};
