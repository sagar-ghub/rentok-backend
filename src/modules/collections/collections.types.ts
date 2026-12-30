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

export type LedgerTransactionType =
  | "OPENING_BALANCE"
  | "RENT_CHARGE"
  | "PAYMENT"
  | "CREDIT_CREATED"
  | "CREDIT_APPLIED"
  | "ADVANCE_RECEIVED"
  | "ADVANCE_REFUND"
  | "ADVANCE_ADJUSTMENT"
  | "MAINTENANCE_CHARGE"
  | "LATE_FEE"
  | "RENT_REVISION";

export interface PaymentAllocation {
  month: string; // YYYY-MM
  amountApplied: number;
  type: "RENT_CHARGE" | "CREDIT_APPLIED" | "OPENING_BALANCE";
}

export interface LedgerEntryResponse {
  type: LedgerTransactionType;
  amount: number;
  runningBalance: number;
  dueMonth?: string;
}

export interface CollectPaymentInput {
  tenantId: string;
  amount: number;
  paidOn: Date;
  mode: PaymentMode;
  utr?: string;
  notes?: string;
  dueMonth?: string; // YYYY-MM — which month the payment is for
}

export interface CollectPaymentResponse {
  payment: any;
  receipt: {
    receiptNo: string;
    tenantName?: string;
    amount?: number;
    paidOn?: string;
    balanceDue: number;
    creditBalance: number;
  };
  allocations: PaymentAllocation[];
  ledgerEntries: LedgerEntryResponse[];
}

export interface ReminderInput {
  tenantIds: string[];
  channel: ReminderChannel;
  message?: string;
}

export interface UpdatePaymentInput {
  amount?: number;
  paidOn?: Date;
  mode?: PaymentMode;
  utr?: string;
  notes?: string;
  dueMonth?: string; // YYYY-MM — which month the payment is for
}

export interface PaymentListFilters {
  month?: string;
  tenantId?: string;
  propertyId?: string;
}
