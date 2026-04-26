import mongoose, { Document, Schema } from "mongoose";
import { ExpenseCategory } from "./expenses.types";

export interface IExpenseDocument extends Document {
  propertyId: mongoose.Types.ObjectId;
  category: ExpenseCategory;
  amount: number;
  paidBy: string;
  paidTo: string;
  spentOn: Date;
  month: string;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const expenseSchema = new Schema<IExpenseDocument>(
  {
    propertyId: { type: Schema.Types.ObjectId, ref: "Property", required: true },
    category: { type: String, enum: Object.values(ExpenseCategory), required: true },
    amount: { type: Number, required: true, min: 0 },
    paidBy: { type: String, required: true, trim: true },
    paidTo: { type: String, required: true, trim: true },
    spentOn: { type: Date, required: true },
    month: { type: String, required: true },
    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

expenseSchema.index({ month: 1 });
expenseSchema.index({ propertyId: 1 });
expenseSchema.index({ category: 1 });

export const ExpenseModel = mongoose.model<IExpenseDocument>("Expense", expenseSchema);
