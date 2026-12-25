export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  mobile: string;
  avatarUrl: string;
  roleId: number | null;
  roleCode: string;
  roleName: string;
  customerId: number | null;
  technicianId: number | null;
  permissions: string[];
}

export interface ServiceType {
  id: number;
  name: string;
  code: string;
  customerCharge: string;
  technicianAmount: string;
  platformAmount: string;
  commissionType: string;
  commissionValue: string;
  estimatedMinutes: number;
  description: string;
  imageUrl: string;
  isActive: boolean;
}

export interface AcBrand {
  id: number;
  name: string;
  country: string;
  isActive: boolean;
}

export interface AcType {
  id: number;
  name: string;
  description: string;
  isActive: boolean;
}

export interface ServiceArea {
  id: number;
  name: string;
  city: string;
  state: string;
  pincodePrefix: string;
  isActive: boolean;
}

export interface SparePart {
  id: number;
  name: string;
  sku: string;
  category: string;
  unitPrice: string;
  stockQty: number;
  unit: string;
  isActive: boolean;
}

export interface CatalogData {
  services: ServiceType[];
  brands: AcBrand[];
  acTypes: AcType[];
  serviceAreas: ServiceArea[];
  spareParts: SparePart[];
  settings: Record<string, string>;
}

export interface ComplaintItem {
  id: number;
  complaintNumber: string;
  customerId: number;
  customerName: string | null;
  customerEmail?: string | null;
  mobile: string;
  address: string;
  addressId?: number | null;
  addressLat?: string | null;
  addressLng?: string | null;
  serviceAreaId: number | null;
  serviceAreaName: string | null;
  acTypeId: number;
  acTypeName: string | null;
  acBrandId: number;
  acBrandName: string | null;
  serviceTypeId: number;
  serviceTypeName: string | null;
  description: string;
  remarks?: string;
  preferredDate: string;
  preferredTime: string;
  baseCharge: string;
  additionalCharges: string;
  partsCharge: string;
  totalAmount: string;
  technicianAmount: string;
  platformAmount: string;
  assignedTechnicianId: number | null;
  technicianName: string | null;
  technicianMobile: string | null;
  technicianCode?: string | null;
  technicianRating: string | null;
  technicianLat?: string | null;
  technicianLng?: string | null;
  paymentStatus: string;
  status: string;
  customerConfirmed: boolean;
  cancellationReason?: string;
  commissionSettled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TechnicianItem {
  id: number;
  employeeCode: string;
  fullName: string;
  mobile: string;
  email: string;
  city: string;
  experienceYears: number;
  currentLat?: string | null;
  currentLng?: string | null;
  isVerified: boolean;
  verificationStatus: string;
  status: string;
  maxActiveJobs: number;
  avgRating: string;
  totalRatings: number;
  acceptedCount: number;
  rejectedCount: number;
  isActive: boolean;
  activeJobs: number;
  isFree: boolean;
  walletBalance: string;
  cashInHand: string;
  totalCommission: string;
  totalPenalties: string;
  skillIds: number[];
  areaIds: number[];
}

export interface DashboardData {
  range: string;
  dateBounds: { start: string; end: string };
  kpis: {
    totalComplaints: number;
    pendingComplaints: number;
    activeComplaints: number;
    completedComplaints: number;
    cancelledComplaints: number;
    todaysComplaints: number;
    onlinePayments: number;
    cashPayments: number;
    totalCollection: number;
    pendingPayments: number;
    totalWalletBalance: number;
    totalCashInHand: number;
    availableTechnicians: number;
    assignedTechnicians: number;
    technicianPenaltiesTotal: number;
  };
  charts: {
    dailySeries: Array<{ date: string; complaints: number; revenue: number; online: number; cash: number }>;
    monthlySeries?: Array<{ month: string; complaints: number; completed: number; revenue: number }>;
    statusDistribution: Array<{ name: string; status: string; value: number }>;
    serviceRevenue: Array<{ name: string; revenue: number; count: number; platform: number; technician: number }>;
    techPerformance: Array<{
      id: number;
      name: string;
      employeeCode: string;
      status: string;
      completed: number;
      totalAssigned: number;
      earnings: number;
      walletBalance: number;
      rating: number;
    }>;
    paymentSplit: Array<{ name: string; value: number }>;
  };
}
