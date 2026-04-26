import path from "path";
import { v2 as cloudinary } from "cloudinary";
import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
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
  async list(entityType: DocumentEntityType, entityId: string) {
    return DocumentModel.find({ entityType, entityId }).sort({ createdAt: -1 });
  }

  async upload(payload: UploadDocumentInput, file: UploadedFile, userId: string) {
    try {
      if (!file) {
        throw new AppError("File is required", 400);
      }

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
