export enum ReportType {
  DUES = "dues",
  COMPLAINT = "complaint",
  TENANT = "tenant",
  EXPENSE = "expense",
  LEAD = "lead",
  COLLECTION = "collection",
}

export enum ReportFormat {
  XLSX = "xlsx",
  PDF = "pdf",
}

export interface GenerateReportInput {
  reportType: ReportType;
  from: Date;
  to: Date;
  format: ReportFormat;
}
