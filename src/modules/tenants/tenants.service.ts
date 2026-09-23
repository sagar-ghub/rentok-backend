import mongoose from "mongoose";
import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { assertPropertyAccess, getScopedPropertyIds } from "../auth/accessScope";
import { PaymentModel } from "../collections/collections.model";
import { PropertyModel } from "../properties/properties.model";
import { PropertyOccupancyStatus } from "../properties/properties.types";
import {
  calculateTenantDueAmount,
  getAccruedDueMonths,
} from "./tenants.due";
import { ITenantDocument, TenantModel } from "./tenants.model";
import {
  CreateTenantInput,
  RemoveTenantInput,
  UpdateLeaseInput,
  UpdateTenantInput,
  TenantStatus,
} from "./tenants.types";
import { ledgerService, SettlementResult } from "../finance";

class TenantService {
  private getSecurityDeposit(payload: { securityDeposit?: number; advanceAmount?: number }) {
    return payload.securityDeposit ?? payload.advanceAmount ?? 0;
  }

  private withSecurityDepositAlias<T extends { securityDeposit?: number; advanceAmount?: number }>(
    payload: T
  ): T & { securityDeposit: number; advanceAmount: number } {
    const securityDeposit = this.getSecurityDeposit(payload);
    return {
      ...payload,
      securityDeposit,
      advanceAmount: securityDeposit,
    };
  }

  async list(
    filters: { propertyId?: string; status?: TenantStatus; includeInactive?: boolean },
    userId: string,
    role: UserRole
  ) {
    try {
      const query: Record<string, unknown> = filters.includeInactive ? {} : { active: true };

      const scopedPropertyIds = await getScopedPropertyIds(userId, role);
      if (role !== UserRole.ADMIN) {
        query.propertyId = { $in: scopedPropertyIds ?? [] };
      }

      if (filters.propertyId) {
        if (role !== UserRole.ADMIN && !(scopedPropertyIds ?? []).includes(filters.propertyId)) {
          throw new AppError("Forbidden for this property", 403);
        }
        query.propertyId = filters.propertyId;
      }
      if (filters.status) {
        query.status = filters.status;
      }
      const tenants = await TenantModel.find(query).sort({ createdAt: -1 });
      await this.recomputeDueForTenantCollection(tenants);
      return tenants;
    } catch (error) {
      logger.error("Failed to list tenants", { error, filters });
      throw error;
    }
  }

  async create(payload: CreateTenantInput, userId: string, role: UserRole) {
    try {
      await assertPropertyAccess(payload.propertyId, userId, role);

      const property = await PropertyModel.findOne({
        _id: payload.propertyId,
        active: true,
      });
      if (!property) {
        throw new AppError("Property not found", 404);
      }
      if (payload.joinedOn > new Date()) {
        throw new AppError("joinedOn cannot be in the future", 400);
      }

      const existingActiveTenant = await TenantModel.findOne({
        propertyId: payload.propertyId,
        active: true,
        status: TenantStatus.ACTIVE,
      });
      if (existingActiveTenant) {
        throw new AppError("Property is currently occupied. Remove existing tenant first.", 400);
      }

      const tenant = await TenantModel.create({
        ...this.withSecurityDepositAlias(payload),
        rentDueDayHistory: [
          {
            dueDay: payload.rentDueDay,
            effectiveFrom: payload.joinedOn,
          },
        ],
        status: payload.status ?? TenantStatus.ACTIVE,
        openingDueAmount: payload.openingDueAmount ?? payload.dueAmount ?? 0,
        dueAmount: 0,
        creditBalance: 0,
        kycVerified: payload.kycVerified ?? false,
        createdBy: userId,
      });

      const dueAmount = calculateTenantDueAmount(
        tenant,
        0,
        tenant.openingDueAmount
      );
      tenant.dueAmount = dueAmount;
      await tenant.save();

      if (tenant.status === TenantStatus.ACTIVE) {
        property.occupancyStatus = PropertyOccupancyStatus.OCCUPIED;
        property.currentTenantId = tenant._id as mongoose.Types.ObjectId;
        await property.save();
      }

      logger.info("Tenant created", {
        tenantId: tenant._id.toString(),
        userId,
        dueAmount: tenant.dueAmount,
        accruedMonths: getAccruedDueMonths(
          tenant.joinedOn,
          tenant.rentDueDay,
          new Date(),
          tenant.rentDueDayHistory
        ).length,
      });
      return tenant;
    } catch (error) {
      logger.error("Failed to create tenant", { error, payload, userId });
      throw error;
    }
  }

  async getById(tenantId: string, userId: string, role: UserRole) {
    const tenant = await TenantModel.findOne({ _id: tenantId, active: true });
    if (!tenant) {
      throw new AppError("Tenant not found", 404);
    }
    await assertPropertyAccess(tenant.propertyId.toString(), userId, role);
    await this.recomputeDueForTenantCollection([tenant]);
    return tenant;
  }

  async updateLease(tenantId: string, payload: UpdateLeaseInput, userId: string, role: UserRole) {
    try {
      const existing = await this.getById(tenantId, userId, role);

      const tenant = await TenantModel.findOneAndUpdate(
        { _id: existing._id, active: true },
        { $set: payload },
        { new: true, runValidators: true }
      );

      if (!tenant) {
        throw new AppError("Tenant not found", 404);
      }
      await this.recomputeDueForTenantCollection([tenant]);
      logger.info("Tenant lease updated", { tenantId });
      return tenant;
    } catch (error) {
      logger.error("Failed to update tenant lease", { error, tenantId, payload });
      throw error;
    }
  }

  async updateTenant(tenantId: string, payload: UpdateTenantInput, userId: string, role: UserRole) {
    try {
      const existing = await this.getById(tenantId, userId, role);
      if (payload.joinedOn && payload.joinedOn > new Date()) {
        throw new AppError("joinedOn cannot be in the future", 400);
      }

const updatePayload: UpdateTenantInput & { rentDueDayHistory?: ITenantDocument["rentDueDayHistory"] } =
        payload.securityDeposit !== undefined || payload.advanceAmount !== undefined
          ? this.withSecurityDepositAlias(payload)
          : { ...payload };

      if (payload.rentDueDay && payload.rentDueDay !== existing.rentDueDay) {
        const today = new Date();
        const effectiveFrom = this.nextDueDateOnOrAfter(payload.rentDueDay, today);
        const history = existing.rentDueDayHistory?.length
          ? existing.rentDueDayHistory
          : [{ dueDay: existing.rentDueDay, effectiveFrom: existing.joinedOn }];
        updatePayload.rentDueDayHistory = [
          ...history.filter((change) => change.effectiveFrom < effectiveFrom),
          { dueDay: payload.rentDueDay, effectiveFrom },
        ];
      }

      const tenant = await TenantModel.findOneAndUpdate(
        { _id: existing._id, active: true },
        { $set: updatePayload },
        { new: true, runValidators: true }
      );

      if (!tenant) {
        throw new AppError("Tenant not found", 404);
      }
      await this.recomputeDueForTenantCollection([tenant]);
      logger.info("Tenant updated", { tenantId });
      return tenant;
    } catch (error) {
      logger.error("Failed to update tenant", { error, tenantId, payload });
      throw error;
    }
  }

  async softDelete(
    tenantId: string,
    payload: RemoveTenantInput,
    userId: string,
    role: UserRole
  ) {
    const tenant = await this.getById(tenantId, userId, role);
    const vacatedOn = payload.vacatedOn ?? new Date();
    if (vacatedOn < tenant.joinedOn) {
      throw new AppError("vacatedOn cannot be earlier than joinedOn", 400);
    }

    tenant.active = false;
    tenant.status = TenantStatus.VACATED;
    tenant.vacatedOn = vacatedOn;
    tenant.vacateReason = payload.reason;
    await this.recomputeDueForTenantCollection([tenant]);
    await tenant.save();

    const property = await PropertyModel.findById(tenant.propertyId);
    if (property) {
      property.occupancyStatus = PropertyOccupancyStatus.AVAILABLE;
      property.currentTenantId = undefined;
      await property.save();
    }

    logger.info("Tenant removed from property", { tenantId, reason: payload.reason });
  }

  async getTenantLedger(tenantId: string, userId: string, role: UserRole) {
    const tenant = await this.getById(tenantId, userId, role);
    return ledgerService.getTenantLedger(tenant._id.toString());
  }

  async getTenantOutstanding(tenantId: string, userId: string, role: UserRole) {
    const tenant = await this.getById(tenantId, userId, role);
    const outstanding = await ledgerService.calculateOutstanding(tenant._id.toString());
    return { outstanding };
  }

  async getTenantCredit(tenantId: string, userId: string, role: UserRole) {
    const tenant = await this.getById(tenantId, userId, role);
    const creditBalance = await ledgerService.getCreditBalance(tenant._id.toString());
    return { creditBalance };
  }

  async calculateSettlement(
    tenantId: string,
    vacatedOn: Date,
    userId: string,
    role: UserRole
  ): Promise<SettlementResult> {
    const tenant = await this.getById(tenantId, userId, role);
    return ledgerService.calculateSettlement(tenant._id.toString(), new Date(vacatedOn), userId, role);
  }

  private async recomputeDueForTenantCollection(tenants: ITenantDocument[]) {
    if (!tenants.length) {
      return;
    }

    const now = new Date();
    const tenantIds = tenants.map((tenant) => new mongoose.Types.ObjectId(String(tenant._id)));
    const payments = await PaymentModel.aggregate<{ _id: mongoose.Types.ObjectId; totalPaid: number }>([
      {
        $match: {
          tenantId: { $in: tenantIds },
          paidOn: { $lte: now },
        },
      },
      { $group: { _id: "$tenantId", totalPaid: { $sum: "$amount" } } },
    ]);

    const paidMap = new Map<string, number>(
      payments.map((payment) => [String(payment._id), payment.totalPaid ?? 0])
    );

    const bulkUpdates = tenants
      .map((tenant) => {
        const totalPaid = paidMap.get(String(tenant._id)) ?? 0;
        const dueAmount = calculateTenantDueAmount(
          tenant,
          totalPaid,
          Number(tenant.openingDueAmount ?? 0),
          now
        );
        const currentDue = Number(tenant.dueAmount ?? 0);
        if (currentDue === dueAmount) {
          return null;
        }
        tenant.dueAmount = dueAmount;
        return {
          updateOne: {
            filter: { _id: tenant._id },
            update: { $set: { dueAmount } },
          },
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);

    if (bulkUpdates.length) {
      await TenantModel.bulkWrite(bulkUpdates);
    }
  }

  private nextDueDateOnOrAfter(rentDueDay: number, from: Date): Date {
    const date = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
    const currentMonthDue = new Date(
      Date.UTC(
        date.getUTCFullYear(),
        date.getUTCMonth(),
        Math.min(rentDueDay, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate())
      )
    );
    if (currentMonthDue >= date) {
      return currentMonthDue;
    }
    return new Date(
      Date.UTC(
        date.getUTCFullYear(),
        date.getUTCMonth() + 1,
        Math.min(rentDueDay, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 2, 0)).getUTCDate())
      )
    );
  }
}

export const tenantService = new TenantService();
