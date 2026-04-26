import { Router } from "express";
import { protect } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  createMaintenanceRequest,
  listMaintenanceRequests,
  updateMaintenanceStatus,
} from "./maintenance.controller";
import {
  createMaintenanceSchema,
  maintenanceFilterSchema,
  updateMaintenanceStatusSchema,
} from "./maintenance.schema";

export const maintenanceRouter = Router();

maintenanceRouter.use(protect);
maintenanceRouter.get("/requests", validate(maintenanceFilterSchema, "query"), listMaintenanceRequests);
maintenanceRouter.post("/requests", validate(createMaintenanceSchema), createMaintenanceRequest);
maintenanceRouter.patch(
  "/requests/:requestId/status",
  validate(updateMaintenanceStatusSchema),
  updateMaintenanceStatus
);
