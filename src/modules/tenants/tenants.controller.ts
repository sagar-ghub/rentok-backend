import { Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { tenantService } from "./tenants.service";

export const listTenants = asyncHandler(async (req: AuthRequest, res: Response) => {
  // validate() replaces req.query with the zod-parsed object, so this value
  // may already be a boolean — comparing only against the string "true" made
  // includeInactive permanently false (vacated tenants could never be listed).
  const includeInactiveRaw = req.query.includeInactive as unknown;
  const includeInactive =
    includeInactiveRaw === true ||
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
  const result = await tenantService.getTenantOutstanding(
    String(req.params.tenantId),
    req.user!.userId,
    req.user!.role
  );
  // result is already { outstanding } — wrapping it again would double-nest
  return sendSuccess(res, "Tenant outstanding fetched", result);
});

export const getTenantCredit = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await tenantService.getTenantCredit(
    String(req.params.tenantId),
    req.user!.userId,
    req.user!.role
  );
  // result is already { creditBalance } — avoid double nesting
  return sendSuccess(res, "Tenant credit balance fetched", result);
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
