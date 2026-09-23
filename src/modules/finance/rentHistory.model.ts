import mongoose, { Document, Schema } from "mongoose";

export interface IRentHistoryEntry extends Document {
  tenantId: mongoose.Types.ObjectId;
  propertyId: mongoose.Types.ObjectId;
  monthlyRent: number;
  effectiveFrom: Date;
  effectiveTo?: Date; // Optional end date for historical tracking
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
}

const rentHistorySchema = new Schema<IRentHistoryEntry>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    propertyId: { type: Schema.Types.ObjectId, ref: "Property", required: true },
    monthlyRent: { type: Number, required: true, min: 0 },
    effectiveFrom: { type: Date, required: true, index: true },
    effectiveTo: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

rentHistorySchema.index({ tenantId: 1, effectiveFrom: 1 }, { unique: true });

export const RentHistoryModel = mongoose.model<IRentHistoryEntry>("RentHistory", rentHistorySchema);