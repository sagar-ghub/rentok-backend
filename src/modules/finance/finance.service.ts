import { logger } from "../../config/logger";
import { PaymentModel } from "../collections/collections.model";
import { ExpenseModel } from "../expenses/expenses.model";
import { FinanceSnapshotModel } from "./finance.model";
import { FinanceDateRange, PnlReport } from "./finance.types";

class FinanceService {
  async getPnl(range: FinanceDateRange, userId: string): Promise<PnlReport> {
    try {
      const [collectionAgg, expenseAgg] = await Promise.all([
        PaymentModel.aggregate([
          { $match: { paidOn: { $gte: range.from, $lte: range.to } } },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ]),
        ExpenseModel.aggregate([
          { $match: { spentOn: { $gte: range.from, $lte: range.to } } },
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
