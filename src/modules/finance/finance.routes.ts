import { Router } from "express";
import { protect } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { getPnlReport } from "./finance.controller";
import { pnlReportSchema } from "./finance.schema";

export const financeRouter = Router();

financeRouter.use(protect);
financeRouter.get("/reports/pnl", validate(pnlReportSchema, "query"), getPnlReport);
