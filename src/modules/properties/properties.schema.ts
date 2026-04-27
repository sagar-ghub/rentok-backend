import { z } from "zod";

export const createPropertySchema = z.object({
  name: z.string().trim().min(2),
  address: z.string().trim().min(5),
  caretaker: z.string().trim().min(2).optional(),
  caretakerPhone: z.string().trim().min(8).max(20).optional(),
  caretakerUserIds: z.array(z.string().min(1)).optional(),
});

export const updatePropertySchema = createPropertySchema.partial();

export const assignCaretakerSchema = z.object({
  caretaker: z.string().trim().min(2).optional(),
  caretakerPhone: z.string().trim().min(8).max(20),
  ownerId: z.string().trim().optional(),
});
