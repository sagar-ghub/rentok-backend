export interface PnlReport {
  totalCollection: number;
  totalExpense: number;
  net: number;
}

export interface FinanceDateRange {
  from: Date;
  to: Date;
}
