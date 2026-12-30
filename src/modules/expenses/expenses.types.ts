export enum ExpenseCategory {
  ELECTRICITY = "Electricity",
  WATER = "Water",
  SALARY = "Salary",
  REPAIR = "Repair",
  CLEANING = "Cleaning",
  INTERNET = "Internet",
  OTHER = "Other",
}

export interface CreateExpenseInput {
  propertyId: string;
  category: ExpenseCategory;
  amount: number;
  paidBy: string;
  paidTo: string;
  spentOn: Date;
  notes?: string;
}
