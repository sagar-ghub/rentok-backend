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
  joinedOn: Date;
  advanceAmount: number;
  openingDueAmount: number;
  dueAmount: number;
  status: TenantStatus;
  kycVerified: boolean;
  leaseStart?: Date;
  leaseEnd?: Date;
  remarks?: string;
  active: boolean;
  vacatedOn?: Date;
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
  advanceAmount?: number;
  openingDueAmount?: number;
  dueAmount?: number;
  status?: TenantStatus;
  kycVerified?: boolean;
  leaseStart?: Date;
  leaseEnd?: Date;
  remarks?: string;
}

export interface UpdateLeaseInput {
  leaseEnd?: Date;
  monthlyRent?: number;
  remarks?: string;
}
