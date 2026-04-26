import { z } from "zod";

export const pnlReportSchema = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
});
