import { relations } from 'drizzle-orm';
import {
  roles,
  permissions,
  rolePermissions,
  users,
  serviceAreas,
  acBrands,
  acTypes,
  serviceTypes,
  spareParts,
  customers,
  customerAddresses,
  technicians,
  technicianSkills,
  technicianServiceAreas,
  technicianAvailability,
  servicePriceMatrix,
  commissionRules,
  penaltyRules,
  complaints,
  complaintStatusHistory,
  technicianAssignments,
  complaintAttachments,
  complaintWorkDetails,
  complaintParts,
  payments,
  refunds,
  technicianWallets,
  walletTransactions,
  technicianPenalties,
  cashSettlements,
  customerFeedback,
  notifications,
  notificationPreferences,
  auditLogs,
} from './schema.ts';

export const rolesRelations = relations(roles, ({ many }) => ({
  users: many(users),
  rolePermissions: many(rolePermissions),
}));

export const permissionsRelations = relations(permissions, ({ many }) => ({
  rolePermissions: many(rolePermissions),
}));

export const rolePermissionsRelations = relations(rolePermissions, ({ one }) => ({
  role: one(roles, { fields: [rolePermissions.roleId], references: [roles.id] }),
  permission: one(permissions, { fields: [rolePermissions.permissionId], references: [permissions.id] }),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  role: one(roles, { fields: [users.roleId], references: [roles.id] }),
  customerProfile: one(customers, { fields: [users.id], references: [customers.userId] }),
  technicianProfile: one(technicians, { fields: [users.id], references: [technicians.userId] }),
  notificationPreference: one(notificationPreferences, { fields: [users.id], references: [notificationPreferences.userId] }),
  auditLogs: many(auditLogs),
}));

export const customersRelations = relations(customers, ({ one, many }) => ({
  user: one(users, { fields: [customers.userId], references: [users.id] }),
  serviceArea: one(serviceAreas, { fields: [customers.serviceAreaId], references: [serviceAreas.id] }),
  addresses: many(customerAddresses),
  complaints: many(complaints),
  payments: many(payments),
  feedback: many(customerFeedback),
}));

export const customerAddressesRelations = relations(customerAddresses, ({ one }) => ({
  customer: one(customers, { fields: [customerAddresses.customerId], references: [customers.id] }),
  serviceArea: one(serviceAreas, { fields: [customerAddresses.serviceAreaId], references: [serviceAreas.id] }),
}));

export const techniciansRelations = relations(technicians, ({ one, many }) => ({
  user: one(users, { fields: [technicians.userId], references: [users.id] }),
  wallet: one(technicianWallets, { fields: [technicians.id], references: [technicianWallets.technicianId] }),
  skills: many(technicianSkills),
  serviceAreas: many(technicianServiceAreas),
  availability: many(technicianAvailability),
  assignments: many(technicianAssignments),
  complaints: many(complaints),
  walletTransactions: many(walletTransactions),
  penalties: many(technicianPenalties),
  cashSettlements: many(cashSettlements),
  feedback: many(customerFeedback),
}));

export const technicianSkillsRelations = relations(technicianSkills, ({ one }) => ({
  technician: one(technicians, { fields: [technicianSkills.technicianId], references: [technicians.id] }),
  serviceType: one(serviceTypes, { fields: [technicianSkills.serviceTypeId], references: [serviceTypes.id] }),
}));

export const technicianServiceAreasRelations = relations(technicianServiceAreas, ({ one }) => ({
  technician: one(technicians, { fields: [technicianServiceAreas.technicianId], references: [technicians.id] }),
  serviceArea: one(serviceAreas, { fields: [technicianServiceAreas.serviceAreaId], references: [serviceAreas.id] }),
}));

export const technicianAvailabilityRelations = relations(technicianAvailability, ({ one }) => ({
  technician: one(technicians, { fields: [technicianAvailability.technicianId], references: [technicians.id] }),
}));

export const serviceTypesRelations = relations(serviceTypes, ({ many }) => ({
  priceMatrix: many(servicePriceMatrix),
  commissionRules: many(commissionRules),
  complaints: many(complaints),
  technicianSkills: many(technicianSkills),
}));

export const servicePriceMatrixRelations = relations(servicePriceMatrix, ({ one }) => ({
  serviceType: one(serviceTypes, { fields: [servicePriceMatrix.serviceTypeId], references: [serviceTypes.id] }),
  acType: one(acTypes, { fields: [servicePriceMatrix.acTypeId], references: [acTypes.id] }),
  serviceArea: one(serviceAreas, { fields: [servicePriceMatrix.serviceAreaId], references: [serviceAreas.id] }),
}));

export const commissionRulesRelations = relations(commissionRules, ({ one }) => ({
  serviceType: one(serviceTypes, { fields: [commissionRules.serviceTypeId], references: [serviceTypes.id] }),
  technician: one(technicians, { fields: [commissionRules.technicianId], references: [technicians.id] }),
  serviceArea: one(serviceAreas, { fields: [commissionRules.serviceAreaId], references: [serviceAreas.id] }),
}));

export const complaintsRelations = relations(complaints, ({ one, many }) => ({
  customer: one(customers, { fields: [complaints.customerId], references: [customers.id] }),
  address: one(customerAddresses, { fields: [complaints.addressId], references: [customerAddresses.id] }),
  serviceArea: one(serviceAreas, { fields: [complaints.serviceAreaId], references: [serviceAreas.id] }),
  acType: one(acTypes, { fields: [complaints.acTypeId], references: [acTypes.id] }),
  acBrand: one(acBrands, { fields: [complaints.acBrandId], references: [acBrands.id] }),
  serviceType: one(serviceTypes, { fields: [complaints.serviceTypeId], references: [serviceTypes.id] }),
  assignedTechnician: one(technicians, { fields: [complaints.assignedTechnicianId], references: [technicians.id] }),
  workDetail: one(complaintWorkDetails, { fields: [complaints.id], references: [complaintWorkDetails.complaintId] }),
  feedback: one(customerFeedback, { fields: [complaints.id], references: [customerFeedback.complaintId] }),
  statusHistory: many(complaintStatusHistory),
  assignments: many(technicianAssignments),
  attachments: many(complaintAttachments),
  parts: many(complaintParts),
  payments: many(payments),
  penalties: many(technicianPenalties),
}));

export const complaintStatusHistoryRelations = relations(complaintStatusHistory, ({ one }) => ({
  complaint: one(complaints, { fields: [complaintStatusHistory.complaintId], references: [complaints.id] }),
  changedBy: one(users, { fields: [complaintStatusHistory.changedByUserId], references: [users.id] }),
}));

export const technicianAssignmentsRelations = relations(technicianAssignments, ({ one }) => ({
  complaint: one(complaints, { fields: [technicianAssignments.complaintId], references: [complaints.id] }),
  technician: one(technicians, { fields: [technicianAssignments.technicianId], references: [technicians.id] }),
  assignedBy: one(users, { fields: [technicianAssignments.assignedByUserId], references: [users.id] }),
}));

export const complaintAttachmentsRelations = relations(complaintAttachments, ({ one }) => ({
  complaint: one(complaints, { fields: [complaintAttachments.complaintId], references: [complaints.id] }),
}));

export const complaintWorkDetailsRelations = relations(complaintWorkDetails, ({ one }) => ({
  complaint: one(complaints, { fields: [complaintWorkDetails.complaintId], references: [complaints.id] }),
  technician: one(technicians, { fields: [complaintWorkDetails.technicianId], references: [technicians.id] }),
}));

export const complaintPartsRelations = relations(complaintParts, ({ one }) => ({
  complaint: one(complaints, { fields: [complaintParts.complaintId], references: [complaints.id] }),
  sparePart: one(spareParts, { fields: [complaintParts.sparePartId], references: [spareParts.id] }),
}));

export const paymentsRelations = relations(payments, ({ one, many }) => ({
  complaint: one(complaints, { fields: [payments.complaintId], references: [complaints.id] }),
  customer: one(customers, { fields: [payments.customerId], references: [customers.id] }),
  technician: one(technicians, { fields: [payments.technicianId], references: [technicians.id] }),
  verifiedBy: one(users, { fields: [payments.verifiedByUserId], references: [users.id] }),
  refunds: many(refunds),
}));

export const refundsRelations = relations(refunds, ({ one }) => ({
  payment: one(payments, { fields: [refunds.paymentId], references: [payments.id] }),
  complaint: one(complaints, { fields: [refunds.complaintId], references: [complaints.id] }),
  createdBy: one(users, { fields: [refunds.createdByUserId], references: [users.id] }),
}));

export const technicianWalletsRelations = relations(technicianWallets, ({ one, many }) => ({
  technician: one(technicians, { fields: [technicianWallets.technicianId], references: [technicians.id] }),
  transactions: many(walletTransactions),
}));

export const walletTransactionsRelations = relations(walletTransactions, ({ one }) => ({
  technician: one(technicians, { fields: [walletTransactions.technicianId], references: [technicians.id] }),
  wallet: one(technicianWallets, { fields: [walletTransactions.walletId], references: [technicianWallets.id] }),
  complaint: one(complaints, { fields: [walletTransactions.complaintId], references: [complaints.id] }),
  createdBy: one(users, { fields: [walletTransactions.createdByUserId], references: [users.id] }),
}));

export const technicianPenaltiesRelations = relations(technicianPenalties, ({ one }) => ({
  technician: one(technicians, { fields: [technicianPenalties.technicianId], references: [technicians.id] }),
  complaint: one(complaints, { fields: [technicianPenalties.complaintId], references: [complaints.id] }),
  penaltyRule: one(penaltyRules, { fields: [technicianPenalties.penaltyRuleId], references: [penaltyRules.id] }),
  walletTransaction: one(walletTransactions, { fields: [technicianPenalties.walletTransactionId], references: [walletTransactions.id] }),
  approvedBy: one(users, { fields: [technicianPenalties.approvedByUserId], references: [users.id] }),
}));

export const cashSettlementsRelations = relations(cashSettlements, ({ one }) => ({
  technician: one(technicians, { fields: [cashSettlements.technicianId], references: [technicians.id] }),
  approvedBy: one(users, { fields: [cashSettlements.approvedByUserId], references: [users.id] }),
  walletTransaction: one(walletTransactions, { fields: [cashSettlements.walletTransactionId], references: [walletTransactions.id] }),
}));

export const customerFeedbackRelations = relations(customerFeedback, ({ one }) => ({
  complaint: one(complaints, { fields: [customerFeedback.complaintId], references: [complaints.id] }),
  customer: one(customers, { fields: [customerFeedback.customerId], references: [customers.id] }),
  technician: one(technicians, { fields: [customerFeedback.technicianId], references: [technicians.id] }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  complaint: one(complaints, { fields: [notifications.complaintId], references: [complaints.id] }),
}));

export const notificationPreferencesRelations = relations(notificationPreferences, ({ one }) => ({
  user: one(users, { fields: [notificationPreferences.userId], references: [users.id] }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, { fields: [auditLogs.userId], references: [users.id] }),
}));
