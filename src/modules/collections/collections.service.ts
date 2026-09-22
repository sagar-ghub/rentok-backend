import { v4 as uuid } from "uuid";
import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { assertPropertyAccess, getScopedPropertyIds } from "../auth/accessScope";
import { TenantModel } from "../tenants/tenants.model";
import { PaymentModel, ReminderModel } from "./collections.model";
import { ledgerService } from "../finance";
import {
  CollectPaymentInput,
  PaymentListFilters,
  ReminderInput,
  UpdatePaymentInput,
} from "./collections.types";

class CollectionService {
  async collectPayment(payload: CollectPaymentInput, userId: string, role: UserRole) {
    try {
      const result = await ledgerService.recordPaymentWithLedger(payload, userId, role);

      logger.info("Payment recorded with ledger", {
        tenantId: payload.tenantId,
        amount: payload.amount,
        receiptNo: result.receipt.receiptNo,
        balanceDue: result.receipt.balanceDue,
        creditBalance: result.receipt.creditBalance,
      });

      return result;
    } catch (error) {
      logger.error("Failed to record payment", { error, payload, userId });
      throw error;
    }
  }

  async listPayments(filters: PaymentListFilters, userId: string, role: UserRole) {
    const query: Record<string, unknown> = {};
    const scopedPropertyIds = await getScopedPropertyIds(userId, role);

    if (filters.tenantId) {
      const tenant = await TenantModel.findOne({ _id: filters.tenantId }).select("propertyId");
      if (!tenant) {
        throw new AppError("Tenant not found", 404);
      }
      await assertPropertyAccess(tenant.propertyId.toString(), userId, role);
      query.tenantId = filters.tenantId;
    }

    if (filters.propertyId) {
      await assertPropertyAccess(filters.propertyId, userId, role);
      query.propertyId = filters.propertyId;
    } else if (role !== UserRole.ADMIN) {
      query.propertyId = { $in: scopedPropertyIds ?? [] };
    }

    if (filters.month) {
      query.month = filters.month;
    }

    return PaymentModel.find(query).sort({ paidOn: -1 });
  }

  async updatePayment(paymentId: string, payload: UpdatePaymentInput, userId: string, role: UserRole) {
    try {
      const payment = await PaymentModel.findById(paymentId);
      if (!payment) {
        throw new AppError("Payment not found", 404);
      }

      await assertPropertyAccess(payment.propertyId.toString(), userId, role);

      const nextPaidOn = payload.paidOn ?? payment.paidOn;
      const normalizedPaidOn = nextPaidOn instanceof Date ? nextPaidOn : new Date(nextPaidOn);
      const oldAmount = payment.amount;
      const newAmount = payload.amount ?? payment.amount;

      payment.amount = newAmount;
      payment.paidOn = normalizedPaidOn;
      payment.paidMonth = normalizedPaidOn.toISOString().slice(0, 7);
      payment.month = payment.paidMonth;
      payment.dueMonth = payment.paidMonth;
      payment.mode = payload.mode ?? payment.mode;
      payment.utr = payload.utr ?? payment.utr;
      payment.notes = payload.notes ?? payment.notes;
      await payment.save();

      // Recalculate ledger for this tenant (simplified - in production would need more sophisticated handling)
      const tenant = await TenantModel.findById(payment.tenantId);
      if (tenant) {
        // For now, recalculate from scratch - in production would do delta
        await ledgerService.backfillTenantLedger(tenant._id.toString());
      }

      logger.info("Payment updated", {
        paymentId,
        tenantId: payment.tenantId.toString(),
        oldAmount,
        newAmount,
      });
      return payment;
    } catch (error) {
      logger.error("Failed to update payment", { error, paymentId, payload, userId });
      throw error;
    }
  }

  async queueReminders(payload: ReminderInput, userId: string, role: UserRole) {
    try {
      const scopedPropertyIds = await getScopedPropertyIds(userId, role);
      const query: Record<string, unknown> = {
        _id: { $in: payload.tenantIds },
        active: true,
      };
      if (role !== UserRole.ADMIN) {
        query.propertyId = { $in: scopedPropertyIds ?? [] };
      }

      const tenants = await TenantModel.find(query).select("_id");
      const tenantsCount = tenants.length;
      if (!tenantsCount) {
        throw new AppError("No valid tenants found for reminder", 400);
      }

      const reminder = await ReminderModel.create({
        ...payload,
        tenantIds: tenants.map((tenant) => tenant._id),
        requestedBy: userId,
      });
      logger.info("Reminder job queued", {
        reminderId: reminder._id.toString(),
        tenantCount: payload.tenantIds.length,
      });
      return reminder;
    } catch (error) {
      logger.error("Failed to queue reminders", { error, payload });
      throw error;
    }
  }
}

export const collectionService = new CollectionService();
