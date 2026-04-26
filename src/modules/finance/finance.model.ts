import mongoose, { Document, Schema } from "mongoose";

export interface IFinanceSnapshotDocument extends Document {
  from: Date;
  to: Date;
  totalCollection: number;
  totalExpense: number;
  net: number;
  generatedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const financeSnapshotSchema = new Schema<IFinanceSnapshotDocument>(
  {
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    totalCollection: { type: Number, required: true, min: 0 },
    totalExpense: { type: Number, required: true, min: 0 },
    net: { type: Number, required: true },
    generatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

financeSnapshotSchema.index({ from: 1, to: 1 });

export const FinanceSnapshotModel = mongoose.model<IFinanceSnapshotDocument>(
  "FinanceSnapshot",
  financeSnapshotSchema
);
