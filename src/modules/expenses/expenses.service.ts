import { logger } from "../../config/logger";
import { ExpenseModel } from "./expenses.model";
import { CreateExpenseInput } from "./expenses.types";

class ExpenseService {
  async listByMonth(month: string) {
    return ExpenseModel.find({ month }).sort({ spentOn: -1 });
  }

  async create(payload: CreateExpenseInput, userId: string) {
    try {
      const month = payload.spentOn.toISOString().slice(0, 7);
      const expense = await ExpenseModel.create({
        ...payload,
        month,
        createdBy: userId,
      });
      logger.info("Expense created", { expenseId: expense._id.toString(), month });
      return expense;
    } catch (error) {
      logger.error("Failed to create expense", { error, payload });
      throw error;
    }
  }
}

export const expenseService = new ExpenseService();
