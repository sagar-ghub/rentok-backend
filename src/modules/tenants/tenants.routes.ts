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
  getTenantLedger,
  getTenantOutstanding,
  getTenantCredit,
  calculateSettlement,
} from "./tenants.controller";
import {
  createTenantSchema,
  removeTenantSchema,
  tenantFilterSchema,
  updateTenantSchema,
  updateLeaseSchema,
  settlementSchema,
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

// Ledger & Financial endpoints
tenantRouter.get("/:tenantId/ledger", getTenantLedger);
tenantRouter.get("/:tenantId/outstanding", getTenantOutstanding);
tenantRouter.get("/:tenantId/credit", getTenantCredit);
tenantRouter.post("/:tenantId/settlement", validate(settlementSchema), calculateSettlement);
