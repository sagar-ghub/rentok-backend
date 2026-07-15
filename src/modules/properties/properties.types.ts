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
}
