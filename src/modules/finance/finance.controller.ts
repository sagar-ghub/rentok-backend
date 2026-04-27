import { Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { financeService } from "./finance.service";

export const getPnlReport = asyncHandler(async (req: AuthRequest, res: Response) => {
  const report = await financeService.getPnl(
    {
      from: new Date(req.query.from as string),
      to: new Date(req.query.to as string),
    },
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "PNL report generated", report);
});
