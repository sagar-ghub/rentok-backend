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
  /**
   * securityDeposit and advanceAmount are independent fields. They used to be
   * aliased to each other on every write, which silently overwrote one with
   * the other whenever either was edited — never reintroduce that.
   */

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

      // Capacity: properties with beds (hostels/PGs) hold up to totalBeds
      // tenants; single-unit properties hold one.
      const capacity = Math.max(1, (property as { totalBeds?: number }).totalBeds ?? 1);
      const activeTenantCount = await TenantModel.countDocuments({
        propertyId: payload.propertyId,
        active: true,
        status: TenantStatus.ACTIVE,
      });
      if (activeTenantCount >= capacity) {
        throw new AppError(
          capacity === 1
            ? "Property is currently occupied. Remove existing tenant first."
            : `Property is full (${activeTenantCount}/${capacity} beds occupied).`,
          400
        );
      }

      const tenant = await TenantModel.create({
        ...payload,
        securityDeposit: payload.securityDeposit ?? 0,
        advanceAmount: payload.advanceAmount ?? 0,
        rentDueDayHistory: [
          {
            dueDay: payload.rentDueDay,
            effectiveFrom: payload.joinedOn,
          },
        ],
        rentHistory: [
          {
            monthlyRent: payload.monthlyRent,
            effectiveFrom: payload.joinedOn,
          },
        ],
        prorationMode:
          (property as { prorationMode?: string }).prorationMode ?? "pro_rata_daily",
        // Billing convention: tenant override wins, else the property default.
        billingMode:
          payload.billingMode ??
          (property as { billingMode?: string }).billingMode ??
          "postpaid",
        status: payload.status ?? TenantStatus.ACTIVE,
        openingDueAmount: payload.openingDueAmount ?? payload.dueAmount ?? 0,
        dueAmount: 0,
        creditBalance: 0,
        kycVerified: payload.kycVerified ?? false,
        createdBy: userId,
      });

      // Capacity re-check after insert: two concurrent creates can both pass
      // the count above (check-then-act race). The loser rolls itself back.
      const countAfter = await TenantModel.countDocuments({
        propertyId: payload.propertyId,
        active: true,
        status: TenantStatus.ACTIVE,
      });
      if (countAfter > capacity) {
        await TenantModel.deleteOne({ _id: tenant._id });
        throw new AppError(
          `Property is full (${capacity}/${capacity} beds occupied).`,
          400
        );
      }

      const dueAmount = calculateTenantDueAmount(
        tenant,
        0,
        tenant.openingDueAmount
      );
      tenant.dueAmount = dueAmount;
      await tenant.save();

      if (tenant.status === TenantStatus.ACTIVE) {
        await this.refreshPropertyOccupancy(property._id.toString());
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

  async getById(
    tenantId: string,
    userId: string,
    role: UserRole,
    options: { includeInactive?: boolean } = {}
  ) {
    // Read endpoints (ledger/settlement/outstanding) must work for vacated
    // tenants too — settling a vacated tenant is the whole point of them.
    const query = options.includeInactive ? { _id: tenantId } : { _id: tenantId, active: true };
    const tenant = await TenantModel.findOne(query);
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

      const leasePayload: UpdateLeaseInput & { rentHistory?: ITenantDocument["rentHistory"] } = {
        ...payload,
      };
      if (payload.monthlyRent !== undefined && payload.monthlyRent !== existing.monthlyRent) {
        const effectiveFrom = new Date();
        const history = existing.rentHistory?.length
          ? existing.rentHistory
          : [{ monthlyRent: existing.monthlyRent, effectiveFrom: existing.joinedOn }];
        leasePayload.rentHistory = [
          ...history.filter((change) => change.effectiveFrom < effectiveFrom),
          { monthlyRent: payload.monthlyRent, effectiveFrom },
        ];
      }

      const tenant = await TenantModel.findOneAndUpdate(
        { _id: existing._id, active: true },
        { $set: leasePayload },
        { new: true, runValidators: true }
      );

      if (!tenant) {
        throw new AppError("Tenant not found", 404);
      }
      if (payload.monthlyRent !== undefined && payload.monthlyRent !== existing.monthlyRent) {
        // Rent changed — replay the ledger so persisted charges match the
        // new accrual schedule instead of keeping stale amounts forever.
        await ledgerService.rebuildTenantLedger(tenant._id.toString());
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

      const updatePayload: UpdateTenantInput & {
        rentDueDayHistory?: ITenantDocument["rentDueDayHistory"];
        rentHistory?: ITenantDocument["rentHistory"];
      } = { ...payload };

      // Rent revisions only apply going forward — record the change in
      // rentHistory so past months keep the rate that was active then.
      if (payload.monthlyRent !== undefined && payload.monthlyRent !== existing.monthlyRent) {
        const effectiveFrom = new Date();
        const history = existing.rentHistory?.length
          ? existing.rentHistory
          : [{ monthlyRent: existing.monthlyRent, effectiveFrom: existing.joinedOn }];
        updatePayload.rentHistory = [
          ...history.filter((change) => change.effectiveFrom < effectiveFrom),
          { monthlyRent: payload.monthlyRent, effectiveFrom },
        ];
      }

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
      // Any edit that changes what rent has accrued (or the opening balance)
      // invalidates previously persisted ledger charges — replay the ledger.
      const ledgerAffecting =
        (payload.joinedOn !== undefined &&
          payload.joinedOn.getTime() !== existing.joinedOn.getTime()) ||
        (payload.rentDueDay !== undefined && payload.rentDueDay !== existing.rentDueDay) ||
        (payload.monthlyRent !== undefined && payload.monthlyRent !== existing.monthlyRent) ||
        (payload.openingDueAmount !== undefined &&
          payload.openingDueAmount !== (existing.openingDueAmount ?? 0)) ||
        (payload.billingMode !== undefined &&
          payload.billingMode !== (existing.billingMode ?? "postpaid"));
      if (ledgerAffecting) {
        await ledgerService.rebuildTenantLedger(tenant._id.toString());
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

    // Replay the ledger: a (possibly backdated) vacatedOn can both add the
    // final prorated charge AND invalidate monthly charges after the vacate
    // date, so an insert-only sync is not enough here.
    await ledgerService.rebuildTenantLedger(tenant._id.toString());

    await this.refreshPropertyOccupancy(tenant.propertyId.toString());

    logger.info("Tenant removed from property", { tenantId, reason: payload.reason });
  }

  /** Recompute occupancy from the live tenant count vs bed capacity. */
  private async refreshPropertyOccupancy(propertyId: string): Promise<void> {
    const property = await PropertyModel.findById(propertyId);
    if (!property) return;

    const activeTenants = await TenantModel.find({
      propertyId: property._id,
      active: true,
      status: TenantStatus.ACTIVE,
    }).select("_id");

    const capacity = Math.max(1, (property as { totalBeds?: number }).totalBeds ?? 1);
    const count = activeTenants.length;

    property.occupancyStatus =
      count >= capacity ? PropertyOccupancyStatus.OCCUPIED : PropertyOccupancyStatus.AVAILABLE;
    property.currentTenantId =
      count === 1 ? (activeTenants[0]._id as mongoose.Types.ObjectId) : undefined;
    (property as unknown as { occupiedBeds?: number }).occupiedBeds = count;
    await property.save();
  }

  async getTenantLedger(tenantId: string, userId: string, role: UserRole) {
    const tenant = await this.getById(tenantId, userId, role, { includeInactive: true });
    return ledgerService.getTenantLedger(tenant._id.toString());
  }

  async getTenantOutstanding(tenantId: string, userId: string, role: UserRole) {
    const tenant = await this.getById(tenantId, userId, role, { includeInactive: true });
    const outstanding = await ledgerService.calculateOutstanding(tenant._id.toString());
    return { outstanding };
  }

  async getTenantCredit(tenantId: string, userId: string, role: UserRole) {
    const tenant = await this.getById(tenantId, userId, role, { includeInactive: true });
    const creditBalance = await ledgerService.getCreditBalance(tenant._id.toString());
    return { creditBalance };
  }

  async calculateSettlement(
    tenantId: string,
    vacatedOn: Date,
    userId: string,
    role: UserRole
  ): Promise<SettlementResult> {
    const tenant = await this.getById(tenantId, userId, role, { includeInactive: true });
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
