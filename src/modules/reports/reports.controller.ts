import { Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { reportService } from "./reports.service";

export const generateReport = asyncHandler(async (req: AuthRequest, res: Response) => {
  const report = await reportService.generate(req.body, req.user!.userId);
  return sendSuccess(res, "Report generated", report, 201);
});
