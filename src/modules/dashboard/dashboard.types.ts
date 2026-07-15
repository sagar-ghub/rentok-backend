export interface DashboardSummary {
  totalProperties: number;
  occupiedProperties: number;
  availableProperties: number;
  activeTenants: number;
  pendingDues: number;
  monthCollection: number;
  openMaintenance: number;
  monthExpenses: number;
  totalBeds?: number;
  occupiedBeds?: number;
}
