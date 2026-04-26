import { z } from "zod";
import { NotificationChannel, NotificationType } from "./notifications.types";

export const scheduleNotificationSchema = z.object({
  type: z.nativeEnum(NotificationType),
  tenantId: z.string().optional(),
  notifyOn: z.coerce.date(),
  channels: z.array(z.nativeEnum(NotificationChannel)).min(1),
  message: z.string().trim().optional(),
});
