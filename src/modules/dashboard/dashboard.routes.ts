import { Router } from "express";
import { protect } from "../../middleware/auth";
import { getDashboardSummary } from "./dashboard.controller";

export const dashboardRouter = Router();

dashboardRouter.use(protect);
dashboardRouter.get("/summary", getDashboardSummary);
