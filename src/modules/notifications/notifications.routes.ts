import { Router } from "express";
import { protect } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  listNotifications,
  scheduleNotification,
} from "./notifications.controller";
import { scheduleNotificationSchema } from "./notifications.schema";

export const notificationRouter = Router();

notificationRouter.use(protect);
notificationRouter.get("/", listNotifications);
notificationRouter.post(
  "/schedule",
  validate(scheduleNotificationSchema),
  scheduleNotification
);
