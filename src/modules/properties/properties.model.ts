import mongoose, { Document, Schema } from "mongoose";
import { PropertyOccupancyStatus } from "./properties.types";

export interface IPropertyDocument extends Document {
  name: string;
  address: string;
  caretaker?: string;
  caretakerPhone?: string;
  occupancyStatus: PropertyOccupancyStatus;
  currentTenantId?: mongoose.Types.ObjectId;
  caretakerUserIds: mongoose.Types.ObjectId[];
  active: boolean;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const propertySchema = new Schema<IPropertyDocument>(
  {
    name: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    caretaker: { type: String, trim: true },
    caretakerPhone: { type: String, trim: true },
    occupancyStatus: {
      type: String,
      enum: Object.values(PropertyOccupancyStatus),
      default: PropertyOccupancyStatus.AVAILABLE,
      required: true,
    },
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
