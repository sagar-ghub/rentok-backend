import { logger } from "../../config/logger";
import mongoose from "mongoose";
import { UserRole } from "../../types";
import { getScopedPropertyIds } from "../auth/accessScope";
import { PaymentModel } from "../collections/collections.model";
import { DashboardSnapshotModel } from "./dashboard.model";
import { ExpenseModel } from "../expenses/expenses.model";
import { MaintenanceModel } from "../maintenance/maintenance.model";
import { MaintenanceStatus } from "../maintenance/maintenance.types";
import { PropertyModel } from "../properties/properties.model";
import { PropertyOccupancyStatus } from "../properties/properties.types";
import { TenantModel } from "../tenants/tenants.model";
import { calculateTenantDueAmount } from "../tenants/tenants.due";
import { TenantStatus } from "../tenants/tenants.types";
import { DashboardSummary } from "./dashboard.types";

class DashboardService {
  async getSummary(userId: string, role: UserRole): Promise<DashboardSummary> {
    const now = new Date();
    const month = now.toISOString().slice(0, 7);
    const monthStart = new Date(`${month}-01T00:00:00.000Z`);
    const monthEnd = new Date(now);

    const scopedPropertyIds = await getScopedPropertyIds(userId, role);
    const propertyQuery =
      role === UserRole.ADMIN ? { active: true } : { active: true, _id: { $in: scopedPropertyIds ?? [] } };
    const tenantQuery = role === UserRole.ADMIN ? { active: true } : { active: true, propertyId: { $in: scopedPropertyIds ?? [] } };
    const paymentQuery =
      role === UserRole.ADMIN
        ? { paidOn: { $gte: monthStart, $lte: monthEnd } }
        : {
            paidOn: { $gte: monthStart, $lte: monthEnd },
            propertyId: { $in: scopedPropertyIds ?? [] },
          };
    const expenseQuery =
      role === UserRole.ADMIN
        ? { spentOn: { $gte: monthStart, $lte: monthEnd } }
        : {
            spentOn: { $gte: monthStart, $lte: monthEnd },
            propertyId: { $in: scopedPropertyIds ?? [] },
          };
    const maintenanceQuery =
      role === UserRole.ADMIN
        ? { status: { $in: [MaintenanceStatus.OPEN, MaintenanceStatus.IN_PROGRESS] } }
        : {
            status: { $in: [MaintenanceStatus.OPEN, MaintenanceStatus.IN_PROGRESS] },
            propertyId: { $in: scopedPropertyIds ?? [] },
          };
    const maintenanceExpenseQuery =
      role === UserRole.ADMIN
        ? { servicedOn: { $gte: monthStart, $lte: monthEnd }, status: MaintenanceStatus.RESOLVED }
        : {
            servicedOn: { $gte: monthStart, $lte: monthEnd },
            status: MaintenanceStatus.RESOLVED,
            propertyId: { $in: scopedPropertyIds ?? [] },
          };

    const [
      properties,
      tenants,
      monthCollectionAgg,
      openMaintenance,
      monthExpensesAgg,
      monthMaintenanceExpensesAgg,
    ] = await Promise.all([
      PropertyModel.find(propertyQuery).lean(),
      TenantModel.find(tenantQuery),
      PaymentModel.aggregate([
        { $match: paymentQuery },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      MaintenanceModel.countDocuments(maintenanceQuery),
      ExpenseModel.aggregate([
        { $match: expenseQuery },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      MaintenanceModel.aggregate([
        { $match: maintenanceExpenseQuery },
        {
          $group: {
            _id: null,
            total: { $sum: { $ifNull: ["$actualCost", "$estimatedCost"] } },
          },
        },
      ]),
    ]);

    const activeTenants = tenants.filter((tenant) => tenant.status === TenantStatus.ACTIVE).length;

    const totalBeds = properties.reduce(
      (sum, property) => sum + ((property as { totalBeds?: number }).totalBeds ?? 0),
      0
    );

    const occupiedBedsMatch =
      role === UserRole.ADMIN
        ? { active: true, status: TenantStatus.ACTIVE }
        : {
            propertyId: {
              $in: (scopedPropertyIds ?? []).map((id) => new mongoose.Types.ObjectId(id)),
            },
            active: true,
            status: TenantStatus.ACTIVE,
          };

    const occupiedBedsAgg = await TenantModel.aggregate<{ count: number }>([
      { $match: occupiedBedsMatch },
      { $count: "count" },
    ]);
    const occupiedBeds = occupiedBedsAgg[0]?.count ?? 0;
    const tenantIds = tenants.map((tenant) => tenant._id);
    const paymentsByTenant =
      tenantIds.length === 0
        ? []
        : await PaymentModel.aggregate<{ _id: string; totalPaid: number }>([
            { $match: { tenantId: { $in: tenantIds }, paidOn: { $lte: now } } },
            { $group: { _id: "$tenantId", totalPaid: { $sum: "$amount" } } },
          ]);
    const paidMap = new Map<string, number>(
      paymentsByTenant.map((item) => [String(item._id), item.totalPaid ?? 0])
    );

    let pendingDues = 0;
    const dueUpdates = tenants
      .map((tenant) => {
        const dueAmount = calculateTenantDueAmount(
          tenant,
          paidMap.get(String(tenant._id)) ?? 0,
          tenant.openingDueAmount ?? 0,
          now
        );
        pendingDues += dueAmount;
        if (dueAmount === tenant.dueAmount) {
          return null;
        }
        return {
          updateOne: {
            filter: { _id: tenant._id },
            update: { $set: { dueAmount } },
          },
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);
    if (dueUpdates.length) {
      await TenantModel.bulkWrite(dueUpdates);
    }

    const occupiedProperties = properties.filter(
      (property) => property.occupancyStatus === PropertyOccupancyStatus.OCCUPIED
    ).length;
    const availableProperties = Math.max(0, properties.length - occupiedProperties);

    const summary: DashboardSummary = {
      totalProperties: properties.length,
      occupiedProperties,
      availableProperties,
      activeTenants,
      pendingDues,
      monthCollection: monthCollectionAgg[0]?.total ?? 0,
      openMaintenance,
      monthExpenses: (monthExpensesAgg[0]?.total ?? 0) + (monthMaintenanceExpensesAgg[0]?.total ?? 0),
      totalBeds,
      occupiedBeds,
    };

    await DashboardSnapshotModel.create({
      month,
      ...summary,
      generatedBy: userId,
    });

    logger.info("Dashboard summary generated", { userId, month });
    return summary;
  }
}

export const dashboardService = new DashboardService();
