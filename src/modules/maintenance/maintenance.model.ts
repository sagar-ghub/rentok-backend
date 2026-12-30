import mongoose, { Document, Schema } from "mongoose";
import { MaintenancePriority, MaintenanceStatus } from "./maintenance.types";

export interface IMaintenanceDocument extends Document {
  propertyId: mongoose.Types.ObjectId;
  tenantId?: mongoose.Types.ObjectId;
  roomNumber: string;
  title: string;
  description?: string;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  serviceProvider?: string;
  requestedOn?: Date;
  servicedOn: Date;
  estimatedCost?: number;
  actualCost?: number;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const maintenanceSchema = new Schema<IMaintenanceDocument>(
  {
    propertyId: { type: Schema.Types.ObjectId, ref: "Property", required: true },
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant" },
    roomNumber: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    priority: {
      type: String,
      enum: Object.values(MaintenancePriority),
      default: MaintenancePriority.MEDIUM,
    },
    status: {
      type: String,
      enum: Object.values(MaintenanceStatus),
      default: MaintenanceStatus.OPEN,
    },
    serviceProvider: { type: String, trim: true },
    requestedOn: { type: Date, default: Date.now },
    servicedOn: { type: Date, required: true, default: Date.now },
    estimatedCost: { type: Number, min: 0 },
    actualCost: { type: Number, min: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

maintenanceSchema.index({ status: 1 });
maintenanceSchema.index({ propertyId: 1 });
maintenanceSchema.index({ tenantId: 1 });
maintenanceSchema.index({ servicedOn: -1 });

export const MaintenanceModel = mongoose.model<IMaintenanceDocument>(
  "MaintenanceRequest",
  maintenanceSchema
);
