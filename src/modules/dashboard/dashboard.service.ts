import { logger } from "../../config/logger";
import { PaymentModel } from "../collections/collections.model";
import { DashboardSnapshotModel } from "./dashboard.model";
import { ExpenseModel } from "../expenses/expenses.model";
import { MaintenanceModel } from "../maintenance/maintenance.model";
import { MaintenanceStatus } from "../maintenance/maintenance.types";
import { PropertyModel } from "../properties/properties.model";
import { TenantModel } from "../tenants/tenants.model";
import { TenantStatus } from "../tenants/tenants.types";
import { DashboardSummary } from "./dashboard.types";

class DashboardService {
  async getSummary(userId: string): Promise<DashboardSummary> {
    const now = new Date();
    const month = now.toISOString().slice(0, 7);
    const monthStart = new Date(`${month}-01T00:00:00.000Z`);
    const monthEnd = new Date(now);

    const [
      properties,
      activeTenants,
      pendingDuesAgg,
      monthCollectionAgg,
      openMaintenance,
      monthExpensesAgg,
    ] = await Promise.all([
      PropertyModel.find({ active: true }).lean(),
      TenantModel.countDocuments({ active: true, status: TenantStatus.ACTIVE }),
      TenantModel.aggregate([
        { $match: { active: true } },
        { $group: { _id: null, total: { $sum: "$dueAmount" } } },
      ]),
      PaymentModel.aggregate([
        { $match: { paidOn: { $gte: monthStart, $lte: monthEnd } } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      MaintenanceModel.countDocuments({
        status: { $in: [MaintenanceStatus.OPEN, MaintenanceStatus.IN_PROGRESS] },
      }),
      ExpenseModel.aggregate([
        { $match: { spentOn: { $gte: monthStart, $lte: monthEnd } } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
    ]);

    const totalBeds = properties.reduce((sum, item) => sum + item.totalBeds, 0);
    const occupiedBeds = properties.reduce((sum, item) => sum + item.occupiedBeds, 0);

    const summary: DashboardSummary = {
      totalProperties: properties.length,
      occupiedBeds,
      totalBeds,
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
