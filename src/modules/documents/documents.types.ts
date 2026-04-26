export enum DocumentEntityType {
  TENANT = "tenant",
  PROPERTY = "property",
  MAINTENANCE = "maintenance",
  EXPENSE = "expense",
  SUPPORT = "support",
  REPORT = "report",
  OTHER = "other",
}

export interface UploadDocumentInput {
  entityType: DocumentEntityType;
  entityId: string;
  tags?: string[];
}
