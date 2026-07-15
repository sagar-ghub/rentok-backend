import mongoose, { Document, Schema } from "mongoose";
import {
  NotificationChannel,
  NotificationStatus,
  NotificationType,
} from "./notifications.types";

export interface INotificationDocument extends Document {
  userId: mongoose.Types.ObjectId;
  type: NotificationType;
  title?: string;
  tenantId?: mongoose.Types.ObjectId;
  notifyOn: Date;
  channels: NotificationChannel[];
  message?: string;
  status: NotificationStatus;
  isRead: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotificationDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: Object.values(NotificationType), required: true },
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant" },
    notifyOn: { type: Date, required: true },
    channels: [{ type: String, enum: Object.values(NotificationChannel), required: true }],
    message: { type: String, trim: true },
    status: {
      type: String,
      enum: Object.values(NotificationStatus),
      default: NotificationStatus.SCHEDULED,
    },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ status: 1, notifyOn: 1 });

export const NotificationModel = mongoose.model<INotificationDocument>(
  "Notification",
  notificationSchema
);
