import { Router } from "express";
import { protect } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  createTenant,
  deleteTenant,
  getTenant,
  listTenants,
  updateTenantLease,
} from "./tenants.controller";
import {
  createTenantSchema,
  tenantFilterSchema,
  updateLeaseSchema,
} from "./tenants.schema";

export const tenantRouter = Router();

tenantRouter.use(protect);
tenantRouter.get("/", validate(tenantFilterSchema, "query"), listTenants);
tenantRouter.post("/", validate(createTenantSchema), createTenant);
tenantRouter.get("/:tenantId", getTenant);
tenantRouter.patch(
  "/:tenantId/lease",
  validate(updateLeaseSchema),
  updateTenantLease
);
tenantRouter.delete("/:tenantId", deleteTenant);
