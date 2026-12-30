import mongoose, { Document, Schema } from "mongoose";
import { TenantStatus } from "./tenants.types";

export interface ITenantDocument extends Document {
  fullName: string;
  fullAddress: string;
  phone: string;
  propertyId: mongoose.Types.ObjectId;
  roomNumber?: string;
  monthlyRent: number;
  rentDueDay: number;
  rentDueDayHistory: Array<{
    dueDay: number;
    effectiveFrom: Date;
  }>;
  rentHistory: Array<{
    monthlyRent: number;
    effectiveFrom: Date;
  }>;
  prorationMode?: "pro_rata_daily" | "full_month" | "next_cycle";
  billingMode?: "postpaid" | "prepaid";
  joinedOn: Date;
  securityDeposit: number;
  advanceAmount: number;
  openingDueAmount: number;
  dueAmount: number;
  creditBalance: number; // Tracks overpayments / credit carried forward
  status: TenantStatus;
  kycVerified: boolean;
  leaseStart?: Date;
  leaseEnd?: Date;
  remarks?: string;
  active: boolean;
  vacatedOn?: Date;
  vacateReason?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const tenantSchema = new Schema<ITenantDocument>(
  {
    fullName: { type: String, required: true, trim: true },
    fullAddress: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    propertyId: { type: Schema.Types.ObjectId, ref: "Property", required: true },
    roomNumber: { type: String, trim: true },
    monthlyRent: { type: Number, required: true, min: 0 },
    rentDueDay: { type: Number, required: true, min: 1, max: 31 },
    rentDueDayHistory: {
      type: [
        new Schema(
          {
            dueDay: { type: Number, required: true, min: 1, max: 31 },
            effectiveFrom: { type: Date, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    rentHistory: {
      type: [
        new Schema(
          {
            monthlyRent: { type: Number, required: true, min: 0 },
            effectiveFrom: { type: Date, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    prorationMode: {
      type: String,
      enum: ["pro_rata_daily", "full_month", "next_cycle"],
      default: "pro_rata_daily",
    },
    billingMode: {
      type: String,
      enum: ["postpaid", "prepaid"],
      default: "postpaid",
    },
    joinedOn: { type: Date, required: true },
    securityDeposit: { type: Number, min: 0 },
    advanceAmount: { type: Number, default: 0, min: 0 },
    openingDueAmount: { type: Number, default: 0, min: 0 },
    dueAmount: { type: Number, default: 0, min: 0 },
    creditBalance: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: Object.values(TenantStatus),
      default: TenantStatus.ACTIVE,
    },
    kycVerified: { type: Boolean, default: false },
    leaseStart: { type: Date },
    leaseEnd: { type: Date },
    remarks: { type: String, trim: true },
    active: { type: Boolean, default: true },
    vacatedOn: { type: Date },
    vacateReason: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

tenantSchema.index({ propertyId: 1 });
tenantSchema.index({ status: 1 });
tenantSchema.index({ active: 1 });
tenantSchema.index({ roomNumber: 1, propertyId: 1 });
tenantSchema.index({ phone: 1 });

tenantSchema.post("init", (tenant: ITenantDocument) => {
  if (tenant.securityDeposit === undefined || tenant.securityDeposit === null) {
    tenant.securityDeposit = tenant.advanceAmount ?? 0;
  }
});

export const TenantModel = mongoose.model<ITenantDocument>("Tenant", tenantSchema);
