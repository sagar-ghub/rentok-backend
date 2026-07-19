export enum NotificationType {
  RENT_DUE = "rent_due",
  MAINTENANCE_UPDATE = "maintenance_update",
  SYSTEM = "system",
}

export enum NotificationChannel {
  SMS = "sms",
  EMAIL = "email",
  PUSH = "push",
  WHATSAPP = "whatsapp",
}

export enum NotificationStatus {
  SCHEDULED = "scheduled",
  SENT = "sent",
  FAILED = "failed",
}

export interface ScheduleNotificationInput {
  type: NotificationType;
  title?: string;
  tenantId?: string;
  notifyOn: Date;
  channels: NotificationChannel[];
  message?: string;
}
