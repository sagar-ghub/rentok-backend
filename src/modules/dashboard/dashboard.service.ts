import { logger } from "../../config/logger";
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
    const tenantQuery =
      role === UserRole.ADMIN
        ? { active: true }
        : { active: true, propertyId: { $in: scopedPropertyIds ?? [] } };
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

    const [
      properties,
      activeTenants,
      pendingDuesAgg,
      monthCollectionAgg,
      openMaintenance,
      monthExpensesAgg,
    ] = await Promise.all([
      PropertyModel.find(propertyQuery).lean(),
      TenantModel.countDocuments({ ...tenantQuery, status: TenantStatus.ACTIVE }),
      TenantModel.aggregate([
        { $match: tenantQuery },
        { $group: { _id: null, total: { $sum: "$dueAmount" } } },
      ]),
      PaymentModel.aggregate([
        { $match: paymentQuery },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      MaintenanceModel.countDocuments(maintenanceQuery),
      ExpenseModel.aggregate([
        { $match: expenseQuery },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
    ]);

    const occupiedProperties = properties.filter(
      (property) => property.occupancyStatus === PropertyOccupancyStatus.OCCUPIED
    ).length;
    const availableProperties = Math.max(0, properties.length - occupiedProperties);

    const summary: DashboardSummary = {
      totalProperties: properties.length,
      occupiedProperties,
      availableProperties,
      activeTenants,
      pendingDues: pendingDuesAgg[0]?.total ?? 0,
      monthCollection: monthCollectionAgg[0]?.total ?? 0,
      openMaintenance,
      monthExpenses: monthExpensesAgg[0]?.total ?? 0,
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
