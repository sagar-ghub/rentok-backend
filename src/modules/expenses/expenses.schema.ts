import { z } from "zod";
import { ExpenseCategory } from "./expenses.types";

const monthRegex = /^\d{4}-\d{2}$/;

export const expenseFilterSchema = z.object({
  month: z
    .preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z.string().regex(monthRegex, "month must be YYYY-MM").optional()
    ),
  propertyId: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().optional()
  ),
});

export const createExpenseSchema = z.object({
  propertyId: z.string().min(1),
  category: z.nativeEnum(ExpenseCategory),
  amount: z.number().min(0),
  paidBy: z.string().trim().min(2),
  paidTo: z.string().trim().min(2),
  spentOn: z.coerce.date(),
  notes: z.string().trim().optional(),
});
