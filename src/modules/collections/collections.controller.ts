import { Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { collectionService } from "./collections.service";

export const collectPayment = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await collectionService.collectPayment(
    req.body,
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Payment recorded", result, 201);
});

export const listPayments = asyncHandler(async (req: AuthRequest, res: Response) => {
  const payments = await collectionService.listPayments(
    {
      tenantId: req.query.tenantId as string | undefined,
      propertyId: req.query.propertyId as string | undefined,
      month: req.query.month as string | undefined,
    },
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Payments fetched", { payments });
});

export const updatePayment = asyncHandler(async (req: AuthRequest, res: Response) => {
  const payment = await collectionService.updatePayment(
    String(req.params.paymentId),
    req.body,
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Payment updated", { payment });
});

export const queueReminders = asyncHandler(async (req: AuthRequest, res: Response) => {
  const reminder = await collectionService.queueReminders(
    req.body,
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Reminder job queued", { reminder }, 201);
});
