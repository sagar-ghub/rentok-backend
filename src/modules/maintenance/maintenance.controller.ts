import { Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { maintenanceService } from "./maintenance.service";

export const listMaintenanceRequests = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const requests = await maintenanceService.list(
      req.query.status as never,
      req.query.month as string | undefined,
      req.user!.userId,
      req.user!.role
    );
    return sendSuccess(res, "Maintenance requests fetched", { requests });
  }
);

export const createMaintenanceRequest = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const request = await maintenanceService.create(
      req.body,
      req.user!.userId,
      req.user!.role
    );
    return sendSuccess(res, "Maintenance request created", { request }, 201);
  }
);

export const updateMaintenanceStatus = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const request = await maintenanceService.updateStatus(
      String(req.params.requestId),
      req.body,
      req.user!.userId,
      req.user!.role
    );
    return sendSuccess(res, "Maintenance request updated", { request });
  }
);
