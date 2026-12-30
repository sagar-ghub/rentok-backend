import mongoose, { Document, Schema } from "mongoose";
import { FlatSize, PropertyOccupancyStatus, PropertyType, ProrationMode, BillingMode } from "./properties.types";

export interface IPropertyDocument extends Document {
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
  currentTenantId?: mongoose.Types.ObjectId;
  caretakerUserIds: mongoose.Types.ObjectId[];
  totalBeds?: number;
  occupiedBeds?: number;
  prorationMode?: ProrationMode;
  billingMode?: BillingMode;
  graceDays?: number;
  active: boolean;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const propertySchema = new Schema<IPropertyDocument>(
  {
    name: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: Object.values(PropertyType),
      default: PropertyType.HOSTELS,
    },
    location: { type: String, trim: true },
    floors: { type: Number, min: 0 },
    rooms: { type: Number, min: 0 },
    flatSize: { type: String, enum: Object.values(FlatSize) },
    amenities: { type: String, trim: true },
    caretaker: { type: String, trim: true },
    caretakerPhone: { type: String, trim: true },
    occupancyStatus: {
      type: String,
      enum: Object.values(PropertyOccupancyStatus),
      default: PropertyOccupancyStatus.AVAILABLE,
      required: true,
    },
    totalBeds: { type: Number, min: 0, default: 0 },
    occupiedBeds: { type: Number, min: 0, default: 0 },
    prorationMode: {
      type: String,
      enum: Object.values(ProrationMode),
      default: ProrationMode.PRO_RATA_DAILY,
    },
    billingMode: {
      type: String,
      enum: Object.values(BillingMode),
      default: BillingMode.POSTPAID,
    },
    graceDays: { type: Number, min: 0, default: 0 },
    currentTenantId: { type: Schema.Types.ObjectId, ref: "Tenant" },
    caretakerUserIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
    active: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

propertySchema.index({ active: 1 });
propertySchema.index({ name: 1 });
propertySchema.index({ createdBy: 1 });
propertySchema.index({ caretakerUserIds: 1 });
propertySchema.index({ occupancyStatus: 1 });

export const PropertyModel = mongoose.model<IPropertyDocument>(
  "Property",
  propertySchema
);
