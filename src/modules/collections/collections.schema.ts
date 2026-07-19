import { z } from "zod";
import { PaymentMode, ReminderChannel } from "./collections.types";

const monthRegex = /^\d{4}-\d{2}$/;

export const collectPaymentSchema = z.object({
  tenantId: z.string().min(1),
  amount: z.number().positive(),
  dueMonth: z
    .preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z.string().regex(monthRegex, "dueMonth must be YYYY-MM").optional()
    ),
  paidOn: z.coerce.date(),
  mode: z.nativeEnum(PaymentMode),
  utr: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export const paymentFilterSchema = z.object({
  month: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z
      .string()
      .regex(monthRegex, "month must be YYYY-MM")
      .optional()
  ),
  tenantId: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().optional()
  ),
  propertyId: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().optional()
  ),
});

export const reminderSchema = z.object({
  tenantIds: z.array(z.string().min(1)).min(1),
  channel: z.nativeEnum(ReminderChannel),
  message: z.string().trim().optional(),
});

export const updatePaymentSchema = z.object({
  amount: z.number().positive().optional(),
  dueMonth: z
    .preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z.string().regex(monthRegex, "dueMonth must be YYYY-MM").optional()
    ),
  paidOn: z.coerce.date().optional(),
  mode: z.nativeEnum(PaymentMode).optional(),
  utr: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});
