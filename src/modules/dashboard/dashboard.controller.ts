import { Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { dashboardService } from "./dashboard.service";

export const getDashboardSummary = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const summary = await dashboardService.getSummary(req.user!.userId, req.user!.role);
    return sendSuccess(res, "Dashboard summary fetched", summary);
  }
);
