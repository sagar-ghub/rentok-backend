import { Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { notificationService } from "./notifications.service";

export const listNotifications = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const notifications = await notificationService.listForUser(req.user!.userId);
    return sendSuccess(res, "Notifications fetched", { notifications });
  }
);

export const scheduleNotification = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const notification = await notificationService.schedule(
      req.body,
      req.user!.userId,
      req.user!.role
    );
    return sendSuccess(res, "Notification scheduled", { notification }, 201);
  }
);
