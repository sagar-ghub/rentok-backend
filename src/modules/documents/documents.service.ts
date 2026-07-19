import path from "path";
import { v2 as cloudinary } from "cloudinary";
import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { assertPropertyAccess } from "../auth/accessScope";
import { ExpenseModel } from "../expenses/expenses.model";
import { MaintenanceModel } from "../maintenance/maintenance.model";
import { PropertyModel } from "../properties/properties.model";
import { ReportModel } from "../reports/reports.model";
import { SupportTicketModel } from "../support/support.model";
import { TenantModel } from "../tenants/tenants.model";
import { DocumentModel } from "./documents.model";
import { DocumentEntityType, UploadDocumentInput } from "./documents.types";

interface UploadedFile {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

cloudinary.config({
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
});

const parseTags = (value: unknown): string[] => {
  if (!value) {
    return [];
  }
  if (Array.isArray(value)) {
    return value.map((tag) => String(tag));
  }
  return String(value)
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
};

class DocumentService {
  private async assertEntityAccess(
    entityType: DocumentEntityType,
    entityId: string,
    userId: string,
    role: UserRole
  ): Promise<void> {
    if (entityType === DocumentEntityType.OTHER) {
      return;
    }

    if (entityType === DocumentEntityType.PROPERTY) {
      await assertPropertyAccess(entityId, userId, role);
      return;
    }

    if (entityType === DocumentEntityType.TENANT) {
      const tenant = await TenantModel.findById(entityId).select("propertyId");
      if (!tenant) {
        throw new AppError("Tenant not found", 404);
      }
      await assertPropertyAccess(tenant.propertyId.toString(), userId, role);
      return;
    }

    if (entityType === DocumentEntityType.MAINTENANCE) {
      const request = await MaintenanceModel.findById(entityId).select("propertyId");
      if (!request) {
        throw new AppError("Maintenance request not found", 404);
      }
      await assertPropertyAccess(request.propertyId.toString(), userId, role);
      return;
    }

    if (entityType === DocumentEntityType.EXPENSE) {
      const expense = await ExpenseModel.findById(entityId).select("propertyId");
      if (!expense) {
        throw new AppError("Expense not found", 404);
      }
      await assertPropertyAccess(expense.propertyId.toString(), userId, role);
      return;
    }

    if (entityType === DocumentEntityType.SUPPORT) {
      const ticket = await SupportTicketModel.findById(entityId).select("createdBy");
      if (!ticket) {
        throw new AppError("Support ticket not found", 404);
      }
      if (role !== UserRole.ADMIN && ticket.createdBy.toString() !== userId) {
        throw new AppError("Forbidden for this support ticket", 403);
      }
      return;
    }

    if (entityType === DocumentEntityType.REPORT) {
      const report = await ReportModel.findById(entityId).select("generatedBy");
      if (!report) {
        throw new AppError("Report not found", 404);
      }
      if (role !== UserRole.ADMIN && report.generatedBy.toString() !== userId) {
        throw new AppError("Forbidden for this report", 403);
      }
      return;
    }

    const property = await PropertyModel.findById(entityId).select("_id");
    if (!property) {
      throw new AppError("Document entity not found", 404);
    }
    await assertPropertyAccess(property._id.toString(), userId, role);
  }

  async list(entityType: DocumentEntityType, entityId: string, userId: string, role: UserRole) {
    await this.assertEntityAccess(entityType, entityId, userId, role);
    const query =
      entityType === DocumentEntityType.OTHER && role !== UserRole.ADMIN
        ? { entityType, entityId, uploadedBy: userId }
        : { entityType, entityId };
    return DocumentModel.find(query).sort({ createdAt: -1 });
  }

  async upload(payload: UploadDocumentInput, file: UploadedFile, userId: string, role: UserRole) {
    try {
      if (!file) {
        throw new AppError("File is required", 400);
      }
      await this.assertEntityAccess(payload.entityType, payload.entityId, userId, role);

      if (
        !env.CLOUDINARY_CLOUD_NAME ||
        !env.CLOUDINARY_API_KEY ||
        !env.CLOUDINARY_API_SECRET
      ) {
        throw new AppError("Cloudinary credentials are missing", 500);
      }

      const uploadResult = await new Promise<{
        secure_url: string;
        public_id: string;
      }>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: "rentok/documents",
            resource_type: "auto",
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
        stream.end(file.buffer);
      });

      const document = await DocumentModel.create({
        entityType: payload.entityType,
        entityId: payload.entityId,
        title: path.parse(file.originalname).name,
        fileType: file.mimetype,
        fileName: file.originalname,
        url: uploadResult.secure_url,
        publicId: uploadResult.public_id,
        tags: parseTags(payload.tags),
        uploadedBy: userId,
      });

      logger.info("Document uploaded", {
        documentId: document._id.toString(),
        entityType: payload.entityType,
        entityId: payload.entityId,
      });
      return document;
    } catch (error) {
      logger.error("Failed to upload document", { error, payload, userId });
      throw error;
    }
  }
}

export const documentService = new DocumentService();
