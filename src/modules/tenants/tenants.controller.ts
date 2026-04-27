import { Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { tenantService } from "./tenants.service";

export const listTenants = asyncHandler(async (req: AuthRequest, res: Response) => {
  const includeInactiveRaw = req.query.includeInactive;
  const includeInactive =
    includeInactiveRaw === "true" ||
    includeInactiveRaw === "1";

  const tenants = await tenantService.list({
      propertyId: req.query.propertyId as string | undefined,
      status: req.query.status as never,
      includeInactive,
    },
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Tenants fetched", { tenants });
});

export const createTenant = asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenant = await tenantService.create(req.body, req.user!.userId, req.user!.role);
  return sendSuccess(res, "Tenant created", { tenant }, 201);
});

export const getTenant = asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenant = await tenantService.getById(
    String(req.params.tenantId),
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Tenant fetched", { tenant });
});

export const updateTenantLease = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const tenant = await tenantService.updateLease(
      String(req.params.tenantId),
      req.body,
      req.user!.userId,
      req.user!.role
    );
    return sendSuccess(res, "Tenant lease updated", { tenant });
  }
);

export const updateTenant = asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenant = await tenantService.updateTenant(
    String(req.params.tenantId),
    req.body,
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Tenant updated", { tenant });
});

export const deleteTenant = asyncHandler(async (req: AuthRequest, res: Response) => {
  await tenantService.softDelete(
    String(req.params.tenantId),
    req.body,
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Tenant removed from property");
});
