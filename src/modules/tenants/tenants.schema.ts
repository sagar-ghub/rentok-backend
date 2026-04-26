import { z } from "zod";
import { TenantStatus } from "./tenants.types";

export const createTenantSchema = z.object({
  fullName: z.string().trim().min(2),
  propertyId: z.string().trim().min(1),
  roomNumber: z.string().trim().min(1),
  monthlyRent: z.number().min(0),
  dueAmount: z.number().min(0).optional(),
  status: z.nativeEnum(TenantStatus).optional(),
  kycVerified: z.boolean().optional(),
  leaseStart: z.coerce.date().optional(),
  leaseEnd: z.coerce.date().optional(),
  remarks: z.string().trim().optional(),
});

export const updateLeaseSchema = z.object({
  leaseEnd: z.coerce.date().optional(),
  monthlyRent: z.number().min(0).optional(),
  remarks: z.string().trim().optional(),
});

export const tenantFilterSchema = z.object({
  propertyId: z.string().optional(),
  status: z.nativeEnum(TenantStatus).optional(),
});
