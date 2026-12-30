import { Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { expenseService } from "./expenses.service";

export const listExpenses = asyncHandler(async (req: AuthRequest, res: Response) => {
  const expenses = await expenseService.listByMonth(
    {
      month: req.query.month as string | undefined,
      propertyId: req.query.propertyId as string | undefined,
    },
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Expenses fetched", { expenses });
});

export const createExpense = asyncHandler(async (req: AuthRequest, res: Response) => {
  const expense = await expenseService.create(req.body, req.user!.userId, req.user!.role);
  return sendSuccess(res, "Expense created", { expense }, 201);
});
