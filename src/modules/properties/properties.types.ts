export interface IProperty {
  _id: string;
  name: string;
  address: string;
  caretaker?: string;
  caretakerPhone?: string;
  occupancyStatus: PropertyOccupancyStatus;
  currentTenantId?: string;
  caretakerUserIds?: string[];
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
  caretaker?: string;
  caretakerPhone?: string;
  caretakerUserIds?: string[];
}

export interface UpdatePropertyInput {
  name?: string;
  address?: string;
  caretaker?: string;
  caretakerPhone?: string;
  caretakerUserIds?: string[];
  occupancyStatus?: PropertyOccupancyStatus;
  currentTenantId?: string;
}
