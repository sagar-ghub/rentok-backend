export interface DashboardSummary {
  totalProperties: number;
  occupiedProperties: number;
  availableProperties: number;
  activeTenants: number;
  pendingDues: number;
  monthCollection: number; // Cash collected in period
  rentEarned: number; // Rent charges generated in period
  totalCredit: number; // Sum of all tenant credit balances
  totalDepositsHeld: number; // Sum of all advanceAmount
  prepaidRent: number; // Payments for future months
  outstandingVacatedDues: number; // Dues from vacated tenants
  openMaintenance: number;
  monthExpenses: number;
  totalBeds?: number;
  occupiedBeds?: number;
}
