import { Router } from "express";
import { protect } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  collectPayment,
  listPayments,
  queueReminders,
  updatePayment,
} from "./collections.controller";
import {
  collectPaymentSchema,
  paymentFilterSchema,
  reminderSchema,
  updatePaymentSchema,
} from "./collections.schema";

export const collectionRouter = Router();

collectionRouter.use(protect);
collectionRouter.post("/collect", validate(collectPaymentSchema), collectPayment);
collectionRouter.get("/payments", validate(paymentFilterSchema, "query"), listPayments);
collectionRouter.patch("/payments/:paymentId", validate(updatePaymentSchema), updatePayment);
collectionRouter.post("/reminders", validate(reminderSchema), queueReminders);
