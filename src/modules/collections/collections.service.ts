import { v4 as uuid } from "uuid";
import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { assertPropertyAccess, getScopedPropertyIds } from "../auth/accessScope";
import { TenantModel } from "../tenants/tenants.model";
import { calculateAndPersistTenantDue } from "../tenants/tenants.due";
import { PaymentModel, ReminderModel } from "./collections.model";
import {
  CollectPaymentInput,
  ReminderInput,
  UpdatePaymentInput,
} from "./collections.types";

class CollectionService {
  async collectPayment(payload: CollectPaymentInput, userId: string, role: UserRole) {
    try {
      const tenant = await TenantModel.findOne({ _id: payload.tenantId, active: true });
      if (!tenant) {
        throw new AppError("Tenant not found", 404);
      }
      await assertPropertyAccess(tenant.propertyId.toString(), userId, role);

      const paidOn = payload.paidOn instanceof Date ? payload.paidOn : new Date(payload.paidOn);
      const paidMonth = paidOn.toISOString().slice(0, 7);
      const dueMonth = payload.dueMonth ?? paidOn.toISOString().slice(0, 7);
      const receiptNo = `RCT-${dueMonth}-${uuid().slice(0, 8).toUpperCase()}`;
      const month = paidMonth;

      const payment = await PaymentModel.create({
        ...payload,
        dueMonth,
        paidMonth,
        paidOn,
        month,
        propertyId: tenant.propertyId,
        receiptNo,
        createdBy: userId,
      });

      const dueAmount = await calculateAndPersistTenantDue(tenant, tenant.openingDueAmount);

      logger.info("Payment recorded", {
        tenantId: tenant._id.toString(),
        amount: payload.amount,
        receiptNo,
        dueAmount,
      });

      return {
        payment,
        receipt: {
          receiptNo,
          tenantName: tenant.fullName,
          amount: payload.amount,
          paidOn: paidOn.toISOString(),
          balanceDue: dueAmount,
        },
      };
    } catch (error) {
      logger.error("Failed to record payment", { error, payload, userId });
      throw error;
    }
  }

  async listPayments(month: string | undefined, userId: string, role: UserRole) {
    const query: Record<string, unknown> = {};
    if (month) {
      query.$or = [{ month }, { dueMonth: month }, { paidMonth: month }];
    }
    const scopedPropertyIds = await getScopedPropertyIds(userId, role);
    if (role !== UserRole.ADMIN) {
      query.propertyId = { $in: scopedPropertyIds ?? [] };
    }
    return PaymentModel.find(query).sort({ paidOn: -1 });
  }

  async listTenantPayments(
    tenantId: string,
    month: string | undefined,
    userId: string,
    role: UserRole
  ) {
    const tenant = await TenantModel.findOne({ _id: tenantId }).select("propertyId");
    if (!tenant) {
      throw new AppError("Tenant not found", 404);
    }
    await assertPropertyAccess(tenant.propertyId.toString(), userId, role);

    const query: Record<string, unknown> = { tenantId };
    if (month) {
      query.$or = [{ month }, { dueMonth: month }, { paidMonth: month }];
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
      const nextDueMonth = payload.dueMonth ?? payment.dueMonth;

      payment.amount = payload.amount ?? payment.amount;
      payment.dueMonth = nextDueMonth;
      payment.paidOn = normalizedPaidOn;
      payment.paidMonth = normalizedPaidOn.toISOString().slice(0, 7);
      payment.month = payment.paidMonth;
      payment.mode = payload.mode ?? payment.mode;
      payment.utr = payload.utr ?? payment.utr;
      payment.notes = payload.notes ?? payment.notes;
      await payment.save();

      const tenant = await TenantModel.findById(payment.tenantId);
      if (tenant) {
        await calculateAndPersistTenantDue(tenant, tenant.openingDueAmount);
      }

      logger.info("Payment updated", {
        paymentId,
        tenantId: payment.tenantId.toString(),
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
