import { z } from "zod";
import { ReportFormat, ReportType } from "./reports.types";

export const generateReportSchema = z.object({
  reportType: z.nativeEnum(ReportType),
  from: z.coerce.date(),
  to: z.coerce.date(),
  format: z.nativeEnum(ReportFormat),
}).refine((value) => value.from <= value.to, {
  message: "from must be earlier than or equal to to",
  path: ["from"],
});
