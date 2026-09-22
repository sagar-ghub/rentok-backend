import mongoose, { Document, Schema } from "mongoose";

export type DepositTransactionType =
  | "ADVANCE_RECEIVED"
  | "ADVANCE_REFUND"
  | "ADVANCE_ADJUSTMENT"
  | "ADVANCE_APPLIED_TO_RENT"
  | "ADVANCE_APPLIED_TO_DAMAGES"
  | "ADVANCE_APPLIED_TO_MAINTENANCE";

export interface IDepositLedgerEntry extends Document {
  tenantId: mongoose.Types.ObjectId;
  propertyId: mongoose.Types.ObjectId;
  transactionType: DepositTransactionType;
  amount: number; // Positive = received, Negative = refunded/applied
  effectiveDate: Date;
  relatedPaymentId?: mongoose.Types.ObjectId;
  relatedLedgerId?: mongoose.Types.ObjectId;
  notes?: string;
  runningBalance: number; // Deposit balance AFTER this entry
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const depositLedgerSchema = new Schema<IDepositLedgerEntry>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    propertyId: { type: Schema.Types.ObjectId, ref: "Property", required: true, index: true },
    transactionType: {
      type: String,
      enum: [
        "ADVANCE_RECEIVED",
        "ADVANCE_REFUND",
        "ADVANCE_ADJUSTMENT",
        "ADVANCE_APPLIED_TO_RENT",
        "ADVANCE_APPLIED_TO_DAMAGES",
        "ADVANCE_APPLIED_TO_MAINTENANCE",
      ],
      required: true,
    },
    amount: { type: Number, required: true },
    effectiveDate: { type: Date, required: true, index: true },
    relatedPaymentId: { type: Schema.Types.ObjectId, ref: "Payment" },
    relatedLedgerId: { type: Schema.Types.ObjectId, ref: "RentLedger" },
    notes: { type: String, trim: true },
    runningBalance: { type: Number, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

depositLedgerSchema.index({ tenantId: 1, effectiveDate: 1 });
depositLedgerSchema.index({ tenantId: 1, transactionType: 1 });

export const DepositLedgerModel = mongoose.model<IDepositLedgerEntry>("DepositLedger", depositLedgerSchema);