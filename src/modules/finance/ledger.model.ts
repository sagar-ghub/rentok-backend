import mongoose, { Document, Schema } from "mongoose";

export type LedgerTransactionType =
  | "OPENING_BALANCE"
  | "RENT_CHARGE"
  | "PAYMENT"
  | "CREDIT_CREATED"
  | "CREDIT_APPLIED"
  | "ADVANCE_RECEIVED"
  | "ADVANCE_REFUND"
  | "ADVANCE_ADJUSTMENT"
  | "MAINTENANCE_CHARGE"
  | "LATE_FEE"
  | "RENT_REVISION";

export interface IRentLedgerEntry extends Document {
  tenantId: mongoose.Types.ObjectId;
  propertyId: mongoose.Types.ObjectId;
  transactionType: LedgerTransactionType;
  amount: number; // Positive = charge to tenant, Negative = payment/credit
  effectiveDate: Date;
  dueMonth?: string; // YYYY-MM format for rent charges
  chargeKind?: "INITIAL_PRORATED" | "MONTHLY" | "FINAL_PRORATED";
  paymentId?: mongoose.Types.ObjectId;
  notes?: string;
  runningBalance: number; // Balance AFTER this entry
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ledgerEntrySchema = new Schema<IRentLedgerEntry>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    propertyId: { type: Schema.Types.ObjectId, ref: "Property", required: true, index: true },
    transactionType: {
      type: String,
      enum: [
        "OPENING_BALANCE",
        "RENT_CHARGE",
        "PAYMENT",
        "CREDIT_CREATED",
        "CREDIT_APPLIED",
        "ADVANCE_RECEIVED",
        "ADVANCE_REFUND",
        "ADVANCE_ADJUSTMENT",
        "MAINTENANCE_CHARGE",
        "LATE_FEE",
        "RENT_REVISION",
      ],
      required: true,
    },
    amount: { type: Number, required: true },
    effectiveDate: { type: Date, required: true, index: true },
    dueMonth: { type: String, index: true }, // YYYY-MM
    chargeKind: {
      type: String,
      enum: ["INITIAL_PRORATED", "MONTHLY", "FINAL_PRORATED"],
    },
    paymentId: { type: Schema.Types.ObjectId, ref: "Payment" },
    notes: { type: String, trim: true },
    runningBalance: { type: Number, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

// Compound indexes for common queries
ledgerEntrySchema.index({ tenantId: 1, effectiveDate: 1 });
ledgerEntrySchema.index({ tenantId: 1, transactionType: 1 });
ledgerEntrySchema.index({ tenantId: 1, dueMonth: 1 });
ledgerEntrySchema.index({ propertyId: 1, effectiveDate: 1 });

// Uniqueness backstops for the lazy syncRentCharges path: concurrent syncs
// (parallel API calls, scheduler overlap, multiple instances) must not be able
// to insert the same charge twice. Partial filters keep PAYMENT entries out.
ledgerEntrySchema.index(
  { tenantId: 1, dueMonth: 1, chargeKind: 1 },
  {
    unique: true,
    partialFilterExpression: { transactionType: "RENT_CHARGE" },
  }
);
ledgerEntrySchema.index(
  { tenantId: 1, transactionType: 1 },
  {
    unique: true,
    partialFilterExpression: { transactionType: "OPENING_BALANCE" },
  }
);

export const RentLedgerModel = mongoose.model<IRentLedgerEntry>("RentLedger", ledgerEntrySchema);