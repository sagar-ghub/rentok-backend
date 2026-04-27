export interface IProperty {
  _id: string;
  name: string;
  address: string;
  totalBeds: number;
  occupiedBeds: number;
  caretaker: string;
  caretakerUserIds?: string[];
  active: boolean;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatePropertyInput {
  name: string;
  address: string;
  totalBeds: number;
  occupiedBeds?: number;
  caretaker: string;
  caretakerUserIds?: string[];
}

export interface UpdatePropertyInput {
  name?: string;
  address?: string;
  totalBeds?: number;
  occupiedBeds?: number;
  caretaker?: string;
  caretakerUserIds?: string[];
}
