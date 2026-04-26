import { Router } from "express";
import { protect } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { createExpense, listExpenses } from "./expenses.controller";
import { createExpenseSchema, expenseFilterSchema } from "./expenses.schema";

export const expenseRouter = Router();

expenseRouter.use(protect);
expenseRouter.get("/", validate(expenseFilterSchema, "query"), listExpenses);
expenseRouter.post("/", validate(createExpenseSchema), createExpense);
