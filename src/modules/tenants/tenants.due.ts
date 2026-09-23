import { PaymentModel } from "../collections/collections.model";
import { ITenantDocument } from "./tenants.model";

const toUtcStartOfDay = (value: Date): Date =>
  new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));

const daysInMonthUtc = (year: number, monthIndex: number): number =>
  new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

const dueDateForMonthUtc = (year: number, monthIndex: number, rentDueDay: number): Date => {
  const clampedDay = Math.min(Math.max(1, rentDueDay), daysInMonthUtc(year, monthIndex));
  return new Date(Date.UTC(year, monthIndex, clampedDay));
};

const nextMonth = (year: number, monthIndex: number): { year: number; monthIndex: number } => {
  if (monthIndex === 11) {
    return { year: year + 1, monthIndex: 0 };
  }
  return { year, monthIndex: monthIndex + 1 };
};

const formatDueMonth = (year: number, monthIndex: number): string =>
  `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

type DueDayChange = { dueDay: number; effectiveFrom: Date };

type TenantDueInput = Pick<
  ITenantDocument,
  "joinedOn" | "rentDueDay" | "monthlyRent" | "vacatedOn"
> & {
  rentDueDayHistory?: DueDayChange[];
};

const dueDayForDate = (
  dueDate: Date,
  fallbackDueDay: number,
  dueDayHistory: DueDayChange[] = []
): number => {
  const matchingChanges = dueDayHistory
    .filter((change) => toUtcStartOfDay(change.effectiveFrom) <= dueDate)
    .sort(
      (left, right) =>
        toUtcStartOfDay(left.effectiveFrom).getTime() -
        toUtcStartOfDay(right.effectiveFrom).getTime()
    );
  const matchingChange = matchingChanges[matchingChanges.length - 1];

  return matchingChange?.dueDay ?? fallbackDueDay;
};

const dueDateUsingHistory = (
  year: number,
  monthIndex: number,
  fallbackDueDay: number,
  dueDayHistory: DueDayChange[] = []
): Date => {
  // Exactly one rent bill belongs to each month. When the owner changes the
  // due day, the configured date that is active by that month's end owns the
  // month's bill; this avoids creating both the old and new due dates.
  const monthEnd = new Date(Date.UTC(year, monthIndex, daysInMonthUtc(year, monthIndex)));
  const configuredDay = dueDayForDate(monthEnd, fallbackDueDay, dueDayHistory);
  return dueDateForMonthUtc(year, monthIndex, configuredDay);
};

const getAccruedDueDates = (
  joinedOn: Date,
  rentDueDay: number,
  dueDayHistory: DueDayChange[] = [],
  asOfDate = new Date()
): Date[] => {
  const joinDate = toUtcStartOfDay(joinedOn);
  const asOf = toUtcStartOfDay(asOfDate);
  const dueDates: Date[] = [];
  let year = joinDate.getUTCFullYear();
  let monthIndex = joinDate.getUTCMonth();

  while (true) {
    const dueDate = dueDateUsingHistory(year, monthIndex, rentDueDay, dueDayHistory);
    if (dueDate >= joinDate && dueDate <= asOf) {
      dueDates.push(dueDate);
    }
    if (dueDate > asOf) {
      break;
    }
    const next = nextMonth(year, monthIndex);
    year = next.year;
    monthIndex = next.monthIndex;
  }

  return dueDates;
};

const calculateInitialProratedRent = (
  monthlyRent: number,
  joinedOn: Date,
  firstDueDate?: Date
): number => {
  if (!firstDueDate) {
    return 0;
  }

  // The initial cycle can cross a month boundary (for example, joining on
  // July 20 with an August 15 due date). Price each occupied calendar day by
  // that calendar month's daily rate, including both the join and due dates.
  const cursor = toUtcStartOfDay(joinedOn);
  let proratedRent = 0;
  while (cursor <= firstDueDate) {
    proratedRent +=
      monthlyRent / daysInMonthUtc(cursor.getUTCFullYear(), cursor.getUTCMonth());
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return proratedRent;
};

export const getAccruedDueMonths = (
  joinedOn: Date,
  rentDueDay: number,
  asOfDate = new Date(),
  dueDayHistory: DueDayChange[] = []
): string[] => {
  return getAccruedDueDates(joinedOn, rentDueDay, dueDayHistory, asOfDate).map((date) =>
    formatDueMonth(date.getUTCFullYear(), date.getUTCMonth())
  );
};

export const calculateTenantDueAmount = (
  tenant: TenantDueInput,
  totalPaid: number,
  openingDueAmount = 0,
  asOfDate = new Date()
): number => {
  const dueAsOfDate =
    tenant.vacatedOn && tenant.vacatedOn < asOfDate ? tenant.vacatedOn : asOfDate;
  const dueDates = getAccruedDueDates(
    tenant.joinedOn,
    tenant.rentDueDay,
    tenant.rentDueDayHistory,
    dueAsOfDate
  );
  const firstDueDate = dueDates[0];
  const initialRent = calculateInitialProratedRent(
    tenant.monthlyRent,
    tenant.joinedOn,
    firstDueDate
  );
  const accruedRent = initialRent + Math.max(0, dueDates.length - 1) * tenant.monthlyRent;
  const outstanding = accruedRent + openingDueAmount - totalPaid;
  return Math.max(0, Math.round(outstanding));
};

export const calculateAndPersistTenantDue = async (
  tenant: ITenantDocument,
  openingDueAmount = 0,
  asOfDate = new Date()
): Promise<number> => {
  const paymentAgg = await PaymentModel.aggregate<{ total: number }>([
    {
      $match: {
        tenantId: tenant._id,
        paidOn: { $lte: asOfDate },
      },
    },
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ]);

  const totalPaid = paymentAgg[0]?.total ?? 0;
  const dueAmount = calculateTenantDueAmount(tenant, totalPaid, openingDueAmount, asOfDate);
  tenant.dueAmount = dueAmount;
  await tenant.save();
  return dueAmount;
};
