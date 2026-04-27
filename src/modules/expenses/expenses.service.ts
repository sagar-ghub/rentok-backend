import { logger } from "../../config/logger";
import { UserRole } from "../../types";
import { assertPropertyAccess, getScopedPropertyIds } from "../auth/accessScope";
import { ExpenseModel } from "./expenses.model";
import { CreateExpenseInput } from "./expenses.types";

class ExpenseService {
  async listByMonth(month: string, userId: string, role: UserRole) {
    const query: Record<string, unknown> = { month };
    const scopedPropertyIds = await getScopedPropertyIds(userId, role);
    if (role !== UserRole.ADMIN) {
      query.propertyId = { $in: scopedPropertyIds ?? [] };
    }
    return ExpenseModel.find(query).sort({ spentOn: -1 });
  }

  async create(payload: CreateExpenseInput, userId: string, role: UserRole) {
    try {
      await assertPropertyAccess(payload.propertyId, userId, role);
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
