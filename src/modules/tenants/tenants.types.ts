export enum TenantStatus {
  ACTIVE = "active",
  NOTICE = "notice",
  VACATED = "vacated",
  INACTIVE = "inactive",
}

export interface ITenant {
  _id: string;
  fullName: string;
  fullAddress: string;
  phone: string;
  propertyId: string;
  roomNumber?: string;
  monthlyRent: number;
  rentDueDay: number;
  rentDueDayHistory?: Array<{
    dueDay: number;
    effectiveFrom: Date;
  }>;
  joinedOn: Date;
  securityDeposit: number;
  advanceAmount: number;
  openingDueAmount: number;
  dueAmount: number;
  creditBalance: number; // Tracks overpayments / credit carried forward
  status: TenantStatus;
  kycVerified: boolean;
  leaseStart?: Date;
  leaseEnd?: Date;
  remarks?: string;
  billingMode?: "postpaid" | "prepaid";
  active: boolean;
  vacatedOn?: Date;
  vacateReason?: string;
}

export interface CreateTenantInput {
  fullName: string;
  fullAddress: string;
  phone: string;
  propertyId: string;
  roomNumber?: string;
  monthlyRent: number;
  rentDueDay: number;
  joinedOn: Date;
  securityDeposit?: number;
  advanceAmount?: number;
  openingDueAmount?: number;
  dueAmount?: number;
  creditBalance?: number;
  status?: TenantStatus;
  kycVerified?: boolean;
  leaseStart?: Date;
  leaseEnd?: Date;
  remarks?: string;
  billingMode?: "postpaid" | "prepaid";
}

export interface UpdateLeaseInput {
  leaseEnd?: Date;
  monthlyRent?: number;
  remarks?: string;
}

export interface UpdateTenantInput {
  fullName?: string;
  fullAddress?: string;
  phone?: string;
  roomNumber?: string;
  monthlyRent?: number;
  rentDueDay?: number;
  joinedOn?: Date;
  securityDeposit?: number;
  advanceAmount?: number;
  openingDueAmount?: number;
  kycVerified?: boolean;
  leaseStart?: Date;
  leaseEnd?: Date;
  remarks?: string;
  billingMode?: "postpaid" | "prepaid";
}

export interface RemoveTenantInput {
  reason: string;
  vacatedOn?: Date;
}
