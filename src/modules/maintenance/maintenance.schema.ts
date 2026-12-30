import { z } from "zod";
import { MaintenancePriority, MaintenanceStatus } from "./maintenance.types";

export const maintenanceFilterSchema = z.object({
  status: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.nativeEnum(MaintenanceStatus).optional()
  ),
  month: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().regex(/^\d{4}-\d{2}$/, "month must be YYYY-MM").optional()
  ),
});

export const createMaintenanceSchema = z.object({
  propertyId: z.string().min(1),
  tenantId: z.string().optional(),
  roomNumber: z.string().min(1),
  title: z.string().min(3),
  description: z.string().optional(),
  priority: z.nativeEnum(MaintenancePriority),
  serviceProvider: z.string().trim().optional(),
  requestedOn: z.coerce.date().optional(),
  servicedOn: z.coerce.date().optional(),
  estimatedCost: z.number().min(0).optional(),
});

export const updateMaintenanceStatusSchema = z.object({
  status: z.nativeEnum(MaintenanceStatus),
  serviceProvider: z.string().trim().optional(),
  actualCost: z.number().min(0).optional(),
});
