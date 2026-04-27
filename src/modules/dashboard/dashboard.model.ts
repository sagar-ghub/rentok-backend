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
    generatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

dashboardSnapshotSchema.index({ month: 1 });

export const DashboardSnapshotModel = mongoose.model<IDashboardSnapshotDocument>(
  "DashboardSnapshot",
  dashboardSnapshotSchema
);
