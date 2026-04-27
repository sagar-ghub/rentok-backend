import { z } from "zod";

export const createPropertySchema = z.object({
  name: z.string().trim().min(2),
  address: z.string().trim().min(5),
  totalBeds: z.number().int().positive(),
  occupiedBeds: z.number().int().min(0).optional(),
  caretaker: z.string().trim().min(2),
  caretakerUserIds: z.array(z.string().min(1)).optional(),
});

export const updatePropertySchema = createPropertySchema.partial();
