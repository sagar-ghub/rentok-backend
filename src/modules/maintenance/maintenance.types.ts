export enum MaintenancePriority {
  LOW = "low",
  MEDIUM = "medium",
  HIGH = "high",
}

export enum MaintenanceStatus {
  OPEN = "open",
  IN_PROGRESS = "in_progress",
  RESOLVED = "resolved",
  CLOSED = "closed",
}

export interface CreateMaintenanceInput {
  propertyId: string;
  tenantId?: string;
  roomNumber: string;
  title: string;
  description?: string;
  priority: MaintenancePriority;
  serviceProvider?: string;
  requestedOn?: Date;
  servicedOn?: Date;
  estimatedCost?: number;
}

export interface UpdateMaintenanceStatusInput {
  status: MaintenanceStatus;
  serviceProvider?: string;
  actualCost?: number;
}
