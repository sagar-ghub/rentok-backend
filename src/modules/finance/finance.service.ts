import mongoose from "mongoose";
import { logger } from "../../config/logger";
import { UserRole } from "../../types";
import { PaymentModel } from "../collections/collections.model";
import { ExpenseModel } from "../expenses/expenses.model";
import { MaintenanceModel } from "../maintenance/maintenance.model";
import { MaintenanceStatus } from "../maintenance/maintenance.types";
import { getScopedPropertyIds } from "../auth/accessScope";
import { FinanceSnapshotModel } from "./finance.model";
import { FinanceDateRange, PnlReport } from "./finance.types";

class FinanceService {
  async getPnl(range: FinanceDateRange, userId: string, role: UserRole): Promise<PnlReport> {
    try {
      const scopedPropertyIds = await getScopedPropertyIds(userId, role);
      // Aggregation $match does not cast strings to ObjectId — without this,
      // every owner/caretaker P&L reads 0 across the board.
      const scopedObjectIds = (scopedPropertyIds ?? []).map(
        (id) => new mongoose.Types.ObjectId(id)
      );
      const paymentMatch =
        role === UserRole.ADMIN
          ? { paidOn: { $gte: range.from, $lte: range.to } }
          : {
              paidOn: { $gte: range.from, $lte: range.to },
              propertyId: { $in: scopedObjectIds },
            };
      const expenseMatch =
        role === UserRole.ADMIN
          ? { spentOn: { $gte: range.from, $lte: range.to } }
          : {
              spentOn: { $gte: range.from, $lte: range.to },
              propertyId: { $in: scopedObjectIds },
            };
      const maintenanceExpenseMatch =
        role === UserRole.ADMIN
          ? {
              servicedOn: { $gte: range.from, $lte: range.to },
              status: MaintenanceStatus.RESOLVED,
              actualCost: { $gt: 0 },
            }
          : {
              servicedOn: { $gte: range.from, $lte: range.to },
              status: MaintenanceStatus.RESOLVED,
              actualCost: { $gt: 0 },
              propertyId: { $in: scopedObjectIds },
            };

      const [collectionAgg, expenseAgg, maintenanceExpenseAgg] = await Promise.all([
        PaymentModel.aggregate([
          { $match: paymentMatch },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ]),
        ExpenseModel.aggregate([
          { $match: expenseMatch },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ]),
        MaintenanceModel.aggregate([
          { $match: maintenanceExpenseMatch },
          { $group: { _id: null, total: { $sum: "$actualCost" } } },
        ]),
      ]);

      const totalCollection = collectionAgg[0]?.total ?? 0;
      const totalExpense = (expenseAgg[0]?.total ?? 0) + (maintenanceExpenseAgg[0]?.total ?? 0);
      const net = totalCollection - totalExpense;

      // Upsert per (range, user) — one row per report, not one per page view
      // Truncate the keys to whole days: a client passing `to = new Date()`
      // must not mint a new snapshot row on every call.
      const dayStart = (d: Date) =>
        new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
      await FinanceSnapshotModel.findOneAndUpdate(
        { from: dayStart(range.from), to: dayStart(range.to), generatedBy: userId },
        { $set: { totalCollection, totalExpense, net } },
        { upsert: true }
      );

      logger.info("PNL generated", { userId, totalCollection, totalExpense, net });
      return { totalCollection, totalExpense, net };
    } catch (error) {
      logger.error("Failed to generate PNL", { error, range, userId });
      throw error;
    }
  }
}

export const financeService = new FinanceService();
