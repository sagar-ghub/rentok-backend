import { v4 as uuid } from "uuid";
import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { assertPropertyAccess, getScopedPropertyIds } from "../auth/accessScope";
import { TenantModel } from "../tenants/tenants.model";
import { PaymentModel, ReminderModel } from "./collections.model";
import { CollectPaymentInput, ReminderInput } from "./collections.types";

class CollectionService {
  async collectPayment(payload: CollectPaymentInput, userId: string, role: UserRole) {
    try {
      const tenant = await TenantModel.findOne({ _id: payload.tenantId, active: true });
      if (!tenant) {
        throw new AppError("Tenant not found", 404);
      }
      await assertPropertyAccess(tenant.propertyId.toString(), userId, role);

      const receiptNo = `RCT-${payload.dueMonth}-${uuid().slice(0, 8).toUpperCase()}`;
      const month = payload.dueMonth;

      const payment = await PaymentModel.create({
        ...payload,
        month,
        propertyId: tenant.propertyId,
        receiptNo,
        createdBy: userId,
      });

      tenant.dueAmount = Math.max(0, tenant.dueAmount - payload.amount);
      await tenant.save();

      logger.info("Payment recorded", {
        tenantId: tenant._id.toString(),
        amount: payload.amount,
        receiptNo,
      });

      return payment;
    } catch (error) {
      logger.error("Failed to record payment", { error, payload, userId });
      throw error;
    }
  }

  async listPayments(month: string | undefined, userId: string, role: UserRole) {
    const query: Record<string, unknown> = {};
    if (month) {
      query.month = month;
    }
    const scopedPropertyIds = await getScopedPropertyIds(userId, role);
    if (role !== UserRole.ADMIN) {
      query.propertyId = { $in: scopedPropertyIds ?? [] };
    }
    return PaymentModel.find(query).sort({ paidOn: -1 });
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
