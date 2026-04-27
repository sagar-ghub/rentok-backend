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

export const getAccruedDueMonths = (
  joinedOn: Date,
  rentDueDay: number,
  asOfDate = new Date()
): string[] => {
  const joinDate = toUtcStartOfDay(joinedOn);
  const asOf = toUtcStartOfDay(asOfDate);

  let year = joinDate.getUTCFullYear();
  let monthIndex = joinDate.getUTCMonth();
  let firstDue = dueDateForMonthUtc(year, monthIndex, rentDueDay);

  if (firstDue < joinDate) {
    const next = nextMonth(year, monthIndex);
    year = next.year;
    monthIndex = next.monthIndex;
    firstDue = dueDateForMonthUtc(year, monthIndex, rentDueDay);
  }

  const dueMonths: string[] = [];
  let cursorDue = firstDue;
  let cursorYear = year;
  let cursorMonthIndex = monthIndex;

  while (cursorDue <= asOf) {
    dueMonths.push(formatDueMonth(cursorYear, cursorMonthIndex));
    const next = nextMonth(cursorYear, cursorMonthIndex);
    cursorYear = next.year;
    cursorMonthIndex = next.monthIndex;
    cursorDue = dueDateForMonthUtc(cursorYear, cursorMonthIndex, rentDueDay);
  }

  return dueMonths;
};

export const calculateTenantDueAmount = (
  tenant: Pick<ITenantDocument, "joinedOn" | "rentDueDay" | "monthlyRent" | "vacatedOn">,
  totalPaid: number,
  openingDueAmount = 0,
  asOfDate = new Date()
): number => {
  const dueAsOfDate =
    tenant.vacatedOn && tenant.vacatedOn < asOfDate ? tenant.vacatedOn : asOfDate;
  const accruedCycles = getAccruedDueMonths(
    tenant.joinedOn,
    tenant.rentDueDay,
    dueAsOfDate
  ).length;
  const accruedRent = accruedCycles * tenant.monthlyRent;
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
