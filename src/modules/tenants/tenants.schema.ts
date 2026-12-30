import { z } from "zod";
import { TenantStatus } from "./tenants.types";

export const createTenantSchema = z.object({
  fullName: z.string().trim().min(2),
  fullAddress: z.string().trim().min(5),
  phone: z.string().trim().min(8).max(20),
  propertyId: z.string().trim().min(1),
  roomNumber: z.string().trim().optional(),
  monthlyRent: z.number().min(0),
  rentDueDay: z.number().int().min(1).max(31),
  joinedOn: z.coerce.date(),
  securityDeposit: z.number().min(0).optional(),
  advanceAmount: z.number().min(0).optional(),
  openingDueAmount: z.number().min(0).optional(),
  dueAmount: z.number().min(0).optional(),
  status: z.nativeEnum(TenantStatus).optional(),
  kycVerified: z.boolean().optional(),
  leaseStart: z.coerce.date().optional(),
  leaseEnd: z.coerce.date().optional(),
  remarks: z.string().trim().optional(),
  // Billing convention override; defaults to the property's billingMode.
  billingMode: z.enum(["postpaid", "prepaid"]).optional(),
});

export const updateLeaseSchema = z.object({
  leaseEnd: z.coerce.date().optional(),
  monthlyRent: z.number().min(0).optional(),
  remarks: z.string().trim().optional(),
});

export const updateTenantSchema = z.object({
  fullName: z.string().trim().min(2).optional(),
  fullAddress: z.string().trim().min(5).optional(),
  phone: z.string().trim().min(8).max(20).optional(),
  roomNumber: z.string().trim().optional(),
  monthlyRent: z.number().min(0).optional(),
  rentDueDay: z.number().int().min(1).max(31).optional(),
  joinedOn: z.coerce.date().optional(),
  securityDeposit: z.number().min(0).optional(),
  advanceAmount: z.number().min(0).optional(),
  openingDueAmount: z.number().min(0).optional(),
  kycVerified: z.boolean().optional(),
  leaseStart: z.coerce.date().optional(),
  leaseEnd: z.coerce.date().optional(),
  remarks: z.string().trim().optional(),
  billingMode: z.enum(["postpaid", "prepaid"]).optional(),
});

export const removeTenantSchema = z.object({
  reason: z.string().trim().min(3),
  vacatedOn: z.coerce.date().optional(),
});

export const settlementSchema = z.object({
  vacatedOn: z.coerce.date(),
});

export const tenantFilterSchema = z.object({
  propertyId: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().optional()
  ),
  status: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.nativeEnum(TenantStatus).optional()
  ),
  includeInactive: z.coerce.boolean().optional().default(false),
});
