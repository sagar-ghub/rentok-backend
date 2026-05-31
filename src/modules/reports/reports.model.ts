import mongoose, { Document, Schema } from "mongoose";
import { ReportFormat, ReportType } from "./reports.types";

export interface IReportDocument extends Document {
  reportType: ReportType;
  from: Date;
  to: Date;
  format: ReportFormat;
  fileName: string;
  downloadUrl: string;
  publicId: string;
  downloadToken?: string;
  fileData?: Buffer;
  mimeType?: string;
  generatedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const reportSchema = new Schema<IReportDocument>(
  {
    reportType: { type: String, enum: Object.values(ReportType), required: true },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    format: { type: String, enum: Object.values(ReportFormat), required: true },
    fileName: { type: String, required: true },
    downloadUrl: { type: String, required: true },
    publicId: { type: String, required: true },
    downloadToken: { type: String },
    fileData: { type: Buffer },
    mimeType: { type: String },
    generatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

reportSchema.index({ reportType: 1 });
reportSchema.index({ createdAt: -1 });
reportSchema.index({ downloadToken: 1 });

export const ReportModel = mongoose.model<IReportDocument>("Report", reportSchema);
