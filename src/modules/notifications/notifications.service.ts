import { logger } from "../../config/logger";
import { NotificationModel } from "./notifications.model";
import { ScheduleNotificationInput } from "./notifications.types";

class NotificationService {
  async listForUser(userId: string) {
    return NotificationModel.find({ userId }).sort({ createdAt: -1 });
  }

  async schedule(payload: ScheduleNotificationInput, userId: string) {
    try {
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
