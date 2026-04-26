import { v2 as cloudinary } from "cloudinary";
import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { PaymentModel } from "../collections/collections.model";
import { ExpenseModel } from "../expenses/expenses.model";
import { MaintenanceModel } from "../maintenance/maintenance.model";
import { TenantModel } from "../tenants/tenants.model";
import { ReportModel } from "./reports.model";
import { GenerateReportInput, ReportType } from "./reports.types";

cloudinary.config({
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
});

class ReportService {
  private async getData(payload: GenerateReportInput): Promise<unknown[]> {
    switch (payload.reportType) {
      case ReportType.DUES:
        return TenantModel.find({
          dueAmount: { $gt: 0 },
          active: true,
          createdAt: { $gte: payload.from, $lte: payload.to },
        }).lean();
      case ReportType.COMPLAINT:
        return MaintenanceModel.find({
          createdAt: { $gte: payload.from, $lte: payload.to },
        }).lean();
      case ReportType.TENANT:
        return TenantModel.find({
          createdAt: { $gte: payload.from, $lte: payload.to },
        }).lean();
      case ReportType.EXPENSE:
        return ExpenseModel.find({
          spentOn: { $gte: payload.from, $lte: payload.to },
        }).lean();
      case ReportType.COLLECTION:
        return PaymentModel.find({
          paidOn: { $gte: payload.from, $lte: payload.to },
        }).lean();
      case ReportType.LEAD:
        return [];
      default:
        return [];
    }
  }

  private buildReportBuffer(payload: GenerateReportInput, rows: unknown[]): Buffer {
    const serialized = JSON.stringify(
      {
        reportType: payload.reportType,
        from: payload.from.toISOString(),
        to: payload.to.toISOString(),
        generatedAt: new Date().toISOString(),
        rows,
      },
      null,
      2
    );
    return Buffer.from(serialized);
  }

  async generate(payload: GenerateReportInput, userId: string) {
    try {
      if (
        !env.CLOUDINARY_CLOUD_NAME ||
        !env.CLOUDINARY_API_KEY ||
        !env.CLOUDINARY_API_SECRET
      ) {
        throw new AppError("Cloudinary credentials are missing", 500);
      }

      const rows = await this.getData(payload);
      const fileName = `${payload.reportType}-${Date.now()}.${payload.format}`;
      const buffer = this.buildReportBuffer(payload, rows);

      const uploadResult = await new Promise<{
        secure_url: string;
        public_id: string;
      }>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: "rentok/reports",
            resource_type: "raw",
            public_id: fileName.replace(/\.[^.]+$/, ""),
            format: payload.format,
          },
          (
            error: Error | undefined,
            result: { secure_url: string; public_id: string } | undefined
          ) => {
            if (error || !result) {
              reject(error ?? new Error("Cloudinary upload failed"));
              return;
            }
            resolve({
              secure_url: result.secure_url,
              public_id: result.public_id,
            });
          }
        );
        stream.end(buffer);
      });

      const report = await ReportModel.create({
        reportType: payload.reportType,
        from: payload.from,
        to: payload.to,
        format: payload.format,
        fileName,
        downloadUrl: uploadResult.secure_url,
        publicId: uploadResult.public_id,
        generatedBy: userId,
      });

      logger.info("Report generated", {
        reportId: report._id.toString(),
        reportType: payload.reportType,
      });

      return {
        reportId: report._id.toString(),
        fileName: report.fileName,
        downloadUrl: report.downloadUrl,
      };
    } catch (error) {
      logger.error("Failed to generate report", { error, payload, userId });
      throw error;
    }
  }
}

export const reportService = new ReportService();
