import { Router } from "express";
import { protect } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  createTenant,
  deleteTenant,
  getTenant,
  listTenants,
  updateTenant,
  updateTenantLease,
} from "./tenants.controller";
import {
  createTenantSchema,
  removeTenantSchema,
  tenantFilterSchema,
  updateTenantSchema,
  updateLeaseSchema,
} from "./tenants.schema";

export const tenantRouter = Router();

tenantRouter.use(protect);
tenantRouter.get("/", validate(tenantFilterSchema, "query"), listTenants);
tenantRouter.post("/", validate(createTenantSchema), createTenant);
tenantRouter.get("/:tenantId", getTenant);
tenantRouter.put("/:tenantId", validate(updateTenantSchema), updateTenant);
tenantRouter.patch(
  "/:tenantId/lease",
  validate(updateLeaseSchema),
  updateTenantLease
);
tenantRouter.patch("/:tenantId/remove", validate(removeTenantSchema), deleteTenant);
