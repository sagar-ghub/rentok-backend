import mongoose, { Document, Schema } from "mongoose";
import {
  PaymentMode,
  ReminderChannel,
  ReminderStatus,
} from "./collections.types";

export interface IPaymentAllocationSubdoc {
  month: string; // YYYY-MM
  amountApplied: number;
  type: "RENT_CHARGE" | "CREDIT_APPLIED" | "OPENING_BALANCE";
}

export interface IPaymentDocument extends Document {
  tenantId: mongoose.Types.ObjectId;
  propertyId: mongoose.Types.ObjectId;
  amount: number;
  dueMonth: string;
  paidMonth: string;
  month: string;
  paidOn: Date;
  mode: PaymentMode;
  utr?: string;
  notes?: string;
  receiptNo: string;
  allocations?: IPaymentAllocationSubdoc[];
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPaymentDocument>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    propertyId: { type: Schema.Types.ObjectId, ref: "Property", required: true },
    amount: { type: Number, required: true, min: 1 },
    dueMonth: { type: String, required: true },
    paidMonth: { type: String, required: true },
    month: { type: String, required: true },
    paidOn: { type: Date, required: true },
    mode: { type: String, enum: Object.values(PaymentMode), required: true },
    utr: { type: String, trim: true },
    notes: { type: String, trim: true },
    receiptNo: { type: String, required: true, unique: true },
    allocations: {
      type: [
        new Schema(
          {
            month: { type: String, required: true },
            amountApplied: { type: Number, required: true },
            type: {
              type: String,
              enum: ["RENT_CHARGE", "CREDIT_APPLIED", "OPENING_BALANCE"],
              required: true,
            },
          },
          { _id: false }
        ),
      ],
      default: undefined,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

paymentSchema.index({ tenantId: 1 });
paymentSchema.index({ propertyId: 1 });
paymentSchema.index({ month: 1 });
paymentSchema.index({ dueMonth: 1 });
paymentSchema.index({ paidMonth: 1 });

export interface IReminderDocument extends Document {
  tenantIds: mongoose.Types.ObjectId[];
  channel: ReminderChannel;
  message?: string;
  status: ReminderStatus;
  requestedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const reminderSchema = new Schema<IReminderDocument>(
  {
    tenantIds: [{ type: Schema.Types.ObjectId, ref: "Tenant", required: true }],
    channel: { type: String, enum: Object.values(ReminderChannel), required: true },
    message: { type: String, trim: true },
    status: {
      type: String,
      enum: Object.values(ReminderStatus),
      default: ReminderStatus.QUEUED,
    },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

reminderSchema.index({ status: 1 });

export const PaymentModel = mongoose.model<IPaymentDocument>("Payment", paymentSchema);
export const ReminderModel = mongoose.model<IReminderDocument>(
  "Reminder",
  reminderSchema
);
