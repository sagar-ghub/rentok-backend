import mongoose, { Document, Schema } from "mongoose";

export interface IDashboardSnapshotDocument extends Document {
  month: string;
  totalProperties: number;
  occupiedProperties: number;
  availableProperties: number;
  activeTenants: number;
  pendingDues: number;
  monthCollection: number;
  openMaintenance: number;
  monthExpenses: number;
  rentEarned?: number;
  totalCredit?: number;
  totalDepositsHeld?: number;
  prepaidRent?: number;
  outstandingVacatedDues?: number;
  totalBeds?: number;
  occupiedBeds?: number;
  generatedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const dashboardSnapshotSchema = new Schema<IDashboardSnapshotDocument>(
  {
    month: { type: String, required: true },
    totalProperties: { type: Number, required: true },
    occupiedProperties: { type: Number, required: true },
    availableProperties: { type: Number, required: true },
    activeTenants: { type: Number, required: true },
    pendingDues: { type: Number, required: true },
    monthCollection: { type: Number, required: true },
    openMaintenance: { type: Number, required: true },
    monthExpenses: { type: Number, required: true },
    rentEarned: { type: Number, default: 0 },
    totalCredit: { type: Number, default: 0 },
    totalDepositsHeld: { type: Number, default: 0 },
    prepaidRent: { type: Number, default: 0 },
    outstandingVacatedDues: { type: Number, default: 0 },
    totalBeds: { type: Number, default: 0 },
    occupiedBeds: { type: Number, default: 0 },
    generatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

dashboardSnapshotSchema.index({ month: 1, generatedBy: 1 }, { unique: true });

export const DashboardSnapshotModel = mongoose.model<IDashboardSnapshotDocument>(
  "DashboardSnapshot",
  dashboardSnapshotSchema
);
