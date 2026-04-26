import { z } from "zod";
import { SupportTicketPriority } from "./support.types";

export const createSupportTicketSchema = z.object({
  subject: z.string().trim().min(3),
  description: z.string().trim().min(5),
  priority: z.nativeEnum(SupportTicketPriority),
});
