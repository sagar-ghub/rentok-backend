import { randomUUID } from "crypto";
import { v2 as cloudinary } from "cloudinary";
import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { getScopedPropertyIds } from "../auth/accessScope";
import { PaymentModel } from "../collections/collections.model";
import { ExpenseModel } from "../expenses/expenses.model";
import { MaintenanceModel } from "../maintenance/maintenance.model";
import { calculateTenantDueAmount } from "../tenants/tenants.due";
import { TenantModel } from "../tenants/tenants.model";
import { reportGenerator } from "./reports.generator";
import { ReportModel } from "./reports.model";
import { GenerateReportInput, ReportFormat, ReportType } from "./reports.types";

cloudinary.config({
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
});

class ReportService {
  private getMimeType(format: ReportFormat): string {
    if (format === ReportFormat.PDF) {
      return "application/pdf";
    }
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }

  private hasCloudinaryConfigured(): boolean {
    return Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
  }

  private async getData(
    payload: GenerateReportInput,
    userId: string,
    role: UserRole
  ): Promise<unknown[]> {
    const scopedPropertyIds = await getScopedPropertyIds(userId, role);
    const scopedPropertyFilter =
      role === UserRole.ADMIN ? {} : { propertyId: { $in: scopedPropertyIds ?? [] } };

    switch (payload.reportType) {
      case ReportType.DUES:
        {
          const tenants = await TenantModel.find({
            ...scopedPropertyFilter,
            joinedOn: { $lte: payload.to },
            // active tenants, plus vacated tenants who still owe money —
            // a dues report that hides vacated dues understates recovery.
            $or: [{ active: true }, { dueAmount: { $gt: 0 } }],
          });
          const tenantIds = tenants.map((tenant) => tenant._id);
          const paymentsByTenant =
            tenantIds.length === 0
              ? []
              : await PaymentModel.aggregate<{ _id: string; totalPaid: number }>([
                  { $match: { tenantId: { $in: tenantIds }, paidOn: { $lte: payload.to } } },
                  { $group: { _id: "$tenantId", totalPaid: { $sum: "$amount" } } },
                ]);
          const paidMap = new Map<string, number>(
            paymentsByTenant.map((item) => [String(item._id), item.totalPaid ?? 0])
          );
          const dueUpdates = tenants.map((tenant) => {
            const dueAmount = calculateTenantDueAmount(
              tenant,
              paidMap.get(String(tenant._id)) ?? 0,
              tenant.openingDueAmount ?? 0,
              payload.to
            );
            tenant.dueAmount = dueAmount;
            return {
              updateOne: {
                filter: { _id: tenant._id },
                update: { $set: { dueAmount } },
              },
            };
          });

          if (dueUpdates.length) {
            await TenantModel.bulkWrite(dueUpdates);
          }

          return tenants
            .filter((tenant) => tenant.dueAmount > 0)
            .map((tenant) => tenant.toObject());
        }
      case ReportType.COMPLAINT:
        return MaintenanceModel.find({
          ...scopedPropertyFilter,
          servicedOn: { $gte: payload.from, $lte: payload.to },
        }).lean();
      case ReportType.TENANT:
        {
          const tenants = await TenantModel.find({
            ...scopedPropertyFilter,
            createdAt: { $gte: payload.from, $lte: payload.to },
          });
          return tenants.map((tenant) => tenant.toObject());
        }
      case ReportType.EXPENSE:
        return ExpenseModel.find({
          ...scopedPropertyFilter,
          spentOn: { $gte: payload.from, $lte: payload.to },
        }).lean();
      case ReportType.COLLECTION:
        return PaymentModel.find({
          ...scopedPropertyFilter,
          paidOn: { $gte: payload.from, $lte: payload.to },
        }).lean();
      case ReportType.LEAD:
        return [];
      default:
        return [];
    }
  }

  async generate(payload: GenerateReportInput, userId: string, role: UserRole) {
    try {
      const rows = await this.getData(payload, userId, role);
      const fileName = `${payload.reportType}-${Date.now()}.${payload.format}`;
      const buffer = await reportGenerator.build(payload, rows);
      const mimeType = this.getMimeType(payload.format);

      let report = await ReportModel.create({
        reportType: payload.reportType,
        from: payload.from,
        to: payload.to,
        format: payload.format,
        fileName,
        downloadUrl: "",
        publicId: "",
        mimeType,
        fileData: buffer,
        generatedBy: userId,
      });

      if (this.hasCloudinaryConfigured()) {
        try {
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

          report.downloadUrl = uploadResult.secure_url;
          report.publicId = uploadResult.public_id;
          report.fileData = undefined;
          await report.save();
        } catch (uploadError) {
          logger.error("Cloudinary upload failed, using local report fallback", {
            uploadError,
            reportId: report._id.toString(),
          });
        }
      }

      if (!report.downloadUrl) {
        const downloadToken = randomUUID();
        report.downloadToken = downloadToken;
        report.downloadUrl = `/api/v1/reports/${report._id.toString()}/download?token=${downloadToken}`;
        report.publicId = `local-${report._id.toString()}`;
        await report.save();
      }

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

  async getDownloadFile(reportId: string, userId: string, role: UserRole) {
    const report = await ReportModel.findById(reportId).select(
      "fileName mimeType fileData generatedBy"
    );
    if (!report) {
      throw new AppError("Report not found", 404);
    }
    if (role !== UserRole.ADMIN && String(report.generatedBy) !== userId) {
      throw new AppError("Forbidden to access this report", 403);
    }
    if (!report.fileData || report.fileData.length === 0) {
      throw new AppError("Report file is stored externally and cannot be downloaded from API", 400);
    }

    return {
      fileName: report.fileName,
      mimeType: report.mimeType || "application/octet-stream",
      fileData: report.fileData,
    };
  }

  async getDownloadFileByToken(reportId: string, token: string | undefined) {
    if (!token) {
      throw new AppError("Download token is required", 401);
    }

    const report = await ReportModel.findOne({
      _id: reportId,
      downloadToken: token,
      // Token links expire after 7 days; use the authenticated download after.
      createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
    }).select("fileName mimeType fileData");

    if (!report) {
      throw new AppError("Report not found", 404);
    }
    if (!report.fileData || report.fileData.length === 0) {
      throw new AppError("Report file is stored externally and cannot be downloaded from API", 400);
    }

    return {
      fileName: report.fileName,
      mimeType: report.mimeType || "application/octet-stream",
      fileData: report.fileData,
    };
  }
}

export const reportService = new ReportService();
