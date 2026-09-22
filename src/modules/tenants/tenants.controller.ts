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

export const getTenantLedger = asyncHandler(async (req: AuthRequest, res: Response) => {
  const ledger = await tenantService.getTenantLedger(
    String(req.params.tenantId),
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Tenant ledger fetched", { ledger });
});

export const getTenantOutstanding = asyncHandler(async (req: AuthRequest, res: Response) => {
  const outstanding = await tenantService.getTenantOutstanding(
    String(req.params.tenantId),
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Tenant outstanding fetched", { outstanding });
});

export const getTenantCredit = asyncHandler(async (req: AuthRequest, res: Response) => {
  const credit = await tenantService.getTenantCredit(
    String(req.params.tenantId),
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Tenant credit balance fetched", { credit });
});

export const calculateSettlement = asyncHandler(async (req: AuthRequest, res: Response) => {
  const settlement = await tenantService.calculateSettlement(
    String(req.params.tenantId),
    req.body.vacatedOn,
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Settlement calculated", { settlement });
});
