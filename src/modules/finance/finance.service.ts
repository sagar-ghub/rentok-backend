import { logger } from "../../config/logger";
import { UserRole } from "../../types";
import { PaymentModel } from "../collections/collections.model";
import { ExpenseModel } from "../expenses/expenses.model";
import { getScopedPropertyIds } from "../auth/accessScope";
import { FinanceSnapshotModel } from "./finance.model";
import { FinanceDateRange, PnlReport } from "./finance.types";

class FinanceService {
  async getPnl(range: FinanceDateRange, userId: string, role: UserRole): Promise<PnlReport> {
    try {
      const scopedPropertyIds = await getScopedPropertyIds(userId, role);
      const paymentMatch =
        role === UserRole.ADMIN
          ? { paidOn: { $gte: range.from, $lte: range.to } }
          : {
              paidOn: { $gte: range.from, $lte: range.to },
              propertyId: { $in: scopedPropertyIds ?? [] },
            };
      const expenseMatch =
        role === UserRole.ADMIN
          ? { spentOn: { $gte: range.from, $lte: range.to } }
          : {
              spentOn: { $gte: range.from, $lte: range.to },
              propertyId: { $in: scopedPropertyIds ?? [] },
            };

      const [collectionAgg, expenseAgg] = await Promise.all([
        PaymentModel.aggregate([
          { $match: paymentMatch },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ]),
        ExpenseModel.aggregate([
          { $match: expenseMatch },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ]),
      ]);

      const totalCollection = collectionAgg[0]?.total ?? 0;
      const totalExpense = expenseAgg[0]?.total ?? 0;
      const net = totalCollection - totalExpense;

      await FinanceSnapshotModel.create({
        from: range.from,
        to: range.to,
        totalCollection,
        totalExpense,
        net,
        generatedBy: userId,
      });

      logger.info("PNL generated", { userId, totalCollection, totalExpense, net });
      return { totalCollection, totalExpense, net };
    } catch (error) {
      logger.error("Failed to generate PNL", { error, range, userId });
      throw error;
    }
  }
}

export const financeService = new FinanceService();
