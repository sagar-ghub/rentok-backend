import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { assertPropertyAccess } from "../auth/accessScope";
import { TenantModel } from "../tenants/tenants.model";
import { NotificationModel } from "./notifications.model";
import { ScheduleNotificationInput } from "./notifications.types";

class NotificationService {
  async listForUser(userId: string) {
    return NotificationModel.find({ userId }).sort({ createdAt: -1 });
  }

  async schedule(payload: ScheduleNotificationInput, userId: string, role: UserRole) {
    try {
      if (payload.tenantId) {
        const tenant = await TenantModel.findById(payload.tenantId).select("propertyId");
        if (!tenant) {
          throw new AppError("Tenant not found", 404);
        }
        await assertPropertyAccess(tenant.propertyId.toString(), userId, role);
      }

      const notification = await NotificationModel.create({
        ...payload,
        userId,
      });
      logger.info("Notification scheduled", {
        notificationId: notification._id.toString(),
        userId,
      });
      return notification;
    } catch (error) {
      logger.error("Failed to schedule notification", { error, payload, userId });
      throw error;
    }
  }
}

export const notificationService = new NotificationService();
