import mongoose, { Document, Schema } from "mongoose";
import { DocumentEntityType } from "./documents.types";

export interface IDocumentDocument extends Document {
  entityType: DocumentEntityType;
  entityId: string;
  title: string;
  fileType: string;
  fileName: string;
  url: string;
  publicId: string;
  tags: string[];
  uploadedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const documentSchema = new Schema<IDocumentDocument>(
  {
    entityType: {
      type: String,
      enum: Object.values(DocumentEntityType),
      required: true,
    },
    entityId: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    fileType: { type: String, required: true },
    fileName: { type: String, required: true },
    url: { type: String, required: true },
    publicId: { type: String, required: true },
    tags: [{ type: String, trim: true }],
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

documentSchema.index({ entityType: 1, entityId: 1 });
documentSchema.index({ tags: 1 });

export const DocumentModel = mongoose.model<IDocumentDocument>(
  "Document",
  documentSchema
);
