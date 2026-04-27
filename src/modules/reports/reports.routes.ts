import { Router } from "express";
import { protect } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { downloadGeneratedReport, generateReport } from "./reports.controller";
import { generateReportSchema } from "./reports.schema";

export const reportRouter = Router();

reportRouter.use(protect);
reportRouter.post("/generate", validate(generateReportSchema), generateReport);
reportRouter.get("/:reportId/download", downloadGeneratedReport);
