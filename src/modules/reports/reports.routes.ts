import { Router } from "express";
import { protect } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { downloadGeneratedReport, downloadGeneratedReportByToken, generateReport } from "./reports.controller";
import { generateReportSchema } from "./reports.schema";

export const reportRouter = Router();

reportRouter.get("/:reportId/download", downloadGeneratedReportByToken);
reportRouter.use(protect);
reportRouter.post("/generate", validate(generateReportSchema), generateReport);
reportRouter.get("/:reportId/auth-download", downloadGeneratedReport);
