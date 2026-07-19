import { Request, Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { reportService } from "./reports.service";

export const generateReport = asyncHandler(async (req: AuthRequest, res: Response) => {
  const report = await reportService.generate(req.body, req.user!.userId, req.user!.role);
  return sendSuccess(res, "Report generated", report, 201);
});

export const downloadGeneratedReport = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const file = await reportService.getDownloadFile(
      String(req.params.reportId),
      req.user!.userId,
      req.user!.role
    );

    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Disposition", `attachment; filename=\"${file.fileName}\"`);
    return res.status(200).send(file.fileData);
  }
);

export const downloadGeneratedReportByToken = asyncHandler(
  async (req: Request, res: Response) => {
    const file = await reportService.getDownloadFileByToken(
      String(req.params.reportId),
      typeof req.query.token === "string" ? req.query.token : undefined
    );

    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Disposition", `attachment; filename=\"${file.fileName}\"`);
    return res.status(200).send(file.fileData);
  }
);
