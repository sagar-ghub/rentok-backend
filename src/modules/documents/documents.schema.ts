import { z } from "zod";
import { DocumentEntityType } from "./documents.types";

export const documentFilterSchema = z.object({
  entityType: z.nativeEnum(DocumentEntityType),
  entityId: z.string().min(1),
});

export const uploadDocumentSchema = z.object({
  entityType: z.nativeEnum(DocumentEntityType),
  entityId: z.string().min(1),
  tags: z.union([z.array(z.string()), z.string()]).optional(),
});
