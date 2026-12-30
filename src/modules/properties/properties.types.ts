export enum PropertyType {
  HOSTELS = "hostels",
  FLAT = "flat",
  VILLA = "villa",
}

export enum FlatSize {
  ONE_BHK = "1BHK",
  TWO_BHK = "2BHK",
  THREE_BHK = "3BHK",
}

export enum ProrationMode {
  FULL_MONTH = "full_month",
  PRO_RATA_DAILY = "pro_rata_daily",
  NEXT_CYCLE = "next_cycle",
}

export enum BillingMode {
  /** Rent billed in arrears — the bill on day D covers the previous period. */
  POSTPAID = "postpaid",
  /** Rent billed in advance — due at period start, move-in stub due on joining. */
  PREPAID = "prepaid",
}

export interface IProperty {
  _id: string;
  name: string;
  address: string;
  type?: PropertyType;
  location?: string;
  floors?: number;
  rooms?: number;
  flatSize?: FlatSize;
  amenities?: string;
  caretaker?: string;
  caretakerPhone?: string;
  occupancyStatus: PropertyOccupancyStatus;
  currentTenantId?: string;
  caretakerUserIds?: string[];
  totalBeds?: number;
  occupiedBeds?: number;
  prorationMode?: ProrationMode;
  billingMode?: BillingMode;
  graceDays?: number;
  active: boolean;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export enum PropertyOccupancyStatus {
  AVAILABLE = "available",
  OCCUPIED = "occupied",
}

export interface CreatePropertyInput {
  name: string;
  address: string;
  type?: PropertyType;
  location?: string;
  floors?: number;
  rooms?: number;
  flatSize?: FlatSize;
  amenities?: string;
  caretaker?: string;
  caretakerPhone?: string;
  caretakerUserIds?: string[];
  totalBeds?: number;
  occupiedBeds?: number;
  prorationMode?: ProrationMode;
  billingMode?: BillingMode;
  graceDays?: number;
}

export interface UpdatePropertyInput {
  name?: string;
  address?: string;
  type?: PropertyType;
  location?: string;
  floors?: number;
  rooms?: number;
  flatSize?: FlatSize;
  amenities?: string;
  caretaker?: string;
  caretakerPhone?: string;
  caretakerUserIds?: string[];
  totalBeds?: number;
  occupiedBeds?: number;
  occupancyStatus?: PropertyOccupancyStatus;
  currentTenantId?: string;
  prorationMode?: ProrationMode;
  billingMode?: BillingMode;
  graceDays?: number;
}
