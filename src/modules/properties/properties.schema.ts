import { z } from "zod";
import { BillingMode, FlatSize, PropertyType, ProrationMode } from "./properties.types";

export const createPropertySchema = z.object({
  name: z.string().trim().min(2),
  address: z.string().trim().min(5),
  type: z.nativeEnum(PropertyType).optional(),
  location: z.string().trim().optional(),
  floors: z.coerce.number().int().min(0).optional(),
  rooms: z.coerce.number().int().min(0).optional(),
  flatSize: z.nativeEnum(FlatSize).optional(),
  amenities: z.string().trim().optional(),
  caretaker: z.string().trim().min(2).optional(),
  // Accept the frontend's field name too
  caretakerName: z.string().trim().min(2).optional(),
  caretakerPhone: z.string().trim().min(8).max(20).optional(),
  caretakerUserIds: z.array(z.string().min(1)).optional(),
  totalBeds: z.coerce.number().int().min(0).optional(),
  prorationMode: z.nativeEnum(ProrationMode).optional(),
  billingMode: z.nativeEnum(BillingMode).optional(),
  graceDays: z.coerce.number().int().min(0).max(28).optional(),
});

export const updatePropertySchema = createPropertySchema.partial();

export const assignCaretakerSchema = z.object({
  caretaker: z.string().trim().min(2).optional(),
  caretakerPhone: z.string().trim().min(8).max(20),
  ownerId: z.string().trim().optional(),
});
