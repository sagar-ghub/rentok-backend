export enum PaymentMode {
  UPI = "UPI",
  CASH = "CASH",
  BANK_TRANSFER = "BANK_TRANSFER",
  CARD = "CARD",
}

export enum ReminderChannel {
  SMS = "sms",
  EMAIL = "email",
  WHATSAPP = "whatsapp",
  PUSH = "push",
}

export enum ReminderStatus {
  QUEUED = "queued",
  PROCESSED = "processed",
  FAILED = "failed",
}

export interface CollectPaymentInput {
  tenantId: string;
  amount: number;
  dueMonth?: string;
  paidOn: Date;
  mode: PaymentMode;
  utr?: string;
  notes?: string;
}

export interface ReminderInput {
  tenantIds: string[];
  channel: ReminderChannel;
  message?: string;
}

export interface UpdatePaymentInput {
  amount?: number;
  dueMonth?: string;
  paidOn?: Date;
  mode?: PaymentMode;
  utr?: string;
  notes?: string;
}

export interface PaymentListFilters {
  month?: string;
  tenantId?: string;
  propertyId?: string;
}
