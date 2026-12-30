import { PaymentModel } from "../collections/collections.model";
import { ITenantDocument } from "./tenants.model";

const toUtcStartOfDay = (value: Date): Date =>
  new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));

const addDaysUtc = (value: Date, days: number): Date => {
  const next = new Date(value);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
};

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

export const formatMonthKey = (date: Date): string =>
  formatDueMonth(date.getUTCFullYear(), date.getUTCMonth());

type DueDayChange = { dueDay: number; effectiveFrom: Date };
export type RentRateChange = { monthlyRent: number; effectiveFrom: Date };

export type ProrationMode = "pro_rata_daily" | "full_month" | "next_cycle";

/**
 * postpaid — rent is billed in arrears: the bill due on day D covers the
 *            PREVIOUS period [prevDue, D). (Classic "pay after you stay".)
 * prepaid  — rent is billed in advance: the bill due on day D covers the
 *            UPCOMING period [D, nextDue), and the move-in stub period is due
 *            immediately on joining. (Classic PG/hostel "pay to stay".)
 */
export type BillingMode = "postpaid" | "prepaid";

export type TenantDueInput = Pick<
  ITenantDocument,
  "joinedOn" | "rentDueDay" | "monthlyRent" | "vacatedOn"
> & {
  rentDueDayHistory?: DueDayChange[];
  rentHistory?: RentRateChange[];
  prorationMode?: ProrationMode;
  billingMode?: BillingMode;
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

/**
 * Monthly rent rate effective on a given date. Rent revisions only apply to
 * billing periods that start on/after their effectiveFrom; historical months
 * keep the rate that was active then.
 */
const rateForDate = (
  date: Date,
  fallbackRent: number,
  rentHistory: RentRateChange[] = []
): number => {
  const matching = rentHistory
    .filter((change) => toUtcStartOfDay(change.effectiveFrom) <= date)
    .sort(
      (left, right) =>
        toUtcStartOfDay(left.effectiveFrom).getTime() -
        toUtcStartOfDay(right.effectiveFrom).getTime()
    );
  const latest = matching[matching.length - 1];
  return latest?.monthlyRent ?? fallbackRent;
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

const firstDueOnOrAfter = (
  joinDate: Date,
  rentDueDay: number,
  dueDayHistory: DueDayChange[] = []
): Date => {
  let year = joinDate.getUTCFullYear();
  let monthIndex = joinDate.getUTCMonth();
  for (;;) {
    const dueDate = dueDateUsingHistory(year, monthIndex, rentDueDay, dueDayHistory);
    if (dueDate >= joinDate) return dueDate;
    const next = nextMonth(year, monthIndex);
    year = next.year;
    monthIndex = next.monthIndex;
  }
};

/**
 * True when [periodStart, periodEnd) spans exactly one calendar month
 * (respecting short-month clamping, e.g. Jan 31 → Feb 28). Periods that are
 * not — they only arise when the due day was changed mid-tenancy — must be
 * prorated daily instead of billed as a flat month.
 */
const isOneCalendarMonth = (periodStart: Date, periodEnd: Date): boolean => {
  const next = nextMonth(periodStart.getUTCFullYear(), periodStart.getUTCMonth());
  const expectedEnd = new Date(
    Date.UTC(
      next.year,
      next.monthIndex,
      Math.min(periodStart.getUTCDate(), daysInMonthUtc(next.year, next.monthIndex))
    )
  );
  return periodEnd.getTime() === expectedEnd.getTime();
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

/**
 * Price each occupied day in [fromDate, toDate] (inclusive) at that calendar
 * month's daily rate, using the rent rate effective on each day.
 */
const prorateDays = (
  fromDate: Date,
  toDate: Date,
  fallbackRent: number,
  rentHistory: RentRateChange[] = []
): number => {
  let total = 0;
  const cursor = toUtcStartOfDay(fromDate);
  const end = toUtcStartOfDay(toDate);
  while (cursor <= end) {
    const rate = rateForDate(cursor, fallbackRent, rentHistory);
    total += rate / daysInMonthUtc(cursor.getUTCFullYear(), cursor.getUTCMonth());
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return total;
};

export type RentChargeKind = "INITIAL_PRORATED" | "MONTHLY" | "FINAL_PRORATED";

export interface RentCharge {
  dueDate: Date;
  dueMonth: string; // YYYY-MM
  amount: number; // rounded to whole currency units
  kind: RentChargeKind;
}

/**
 * The single source of truth for what rent a tenant has accrued.
 *
 * Billing convention (arrears): a bill falling due on due-date D covers the
 * occupancy period from the previous due date (or joinedOn) up to, but not
 * including, D. So:
 *  - first bill (on the first due date on/after joinedOn): prorated daily for
 *    [joinedOn, firstDue - 1 day];
 *  - every later bill: one full month at the rate effective at the period
 *    start (so rent revisions never rewrite history);
 *  - on vacate: a final prorated bill for [lastDue, vacatedOn] covering the
 *    days lived past the last full billing period.
 *
 * Both the on-the-fly due calculation and the persisted RentLedger charges are
 * generated from this schedule, so they can never disagree.
 */
export const getRentChargeSchedule = (
  tenant: TenantDueInput,
  asOfDate = new Date()
): RentCharge[] => {
  const vacatedOn = tenant.vacatedOn ? toUtcStartOfDay(tenant.vacatedOn) : undefined;
  const asOf = toUtcStartOfDay(asOfDate);
  const accrualEnd = vacatedOn && vacatedOn < asOf ? vacatedOn : asOf;

  const joinDate = toUtcStartOfDay(tenant.joinedOn);
  const dueDates = getAccruedDueDates(
    tenant.joinedOn,
    tenant.rentDueDay,
    tenant.rentDueDayHistory,
    accrualEnd
  );

  const charges: RentCharge[] = [];

  const prorationMode: ProrationMode = tenant.prorationMode ?? "pro_rata_daily";
  const billingMode: BillingMode = tenant.billingMode ?? "postpaid";

  // ---------------------------------------------------------------- PREPAID
  // Advance billing: every bill is due at the START of the period it covers.
  if (billingMode === "prepaid") {
    const firstDue = firstDueOnOrAfter(
      joinDate,
      tenant.rentDueDay,
      tenant.rentDueDayHistory
    );

    // Move-in stub period [joinedOn, firstDue) is due IMMEDIATELY on joining.
    if (joinDate < firstDue && joinDate <= accrualEnd && prorationMode !== "next_cycle") {
      const initialEnd = addDaysUtc(firstDue, -1);
      const stubEnd = vacatedOn && vacatedOn < initialEnd ? vacatedOn : initialEnd;
      const amount =
        prorationMode === "full_month"
          ? Math.round(rateForDate(joinDate, tenant.monthlyRent, tenant.rentHistory))
          : Math.round(
              prorateDays(joinDate, stubEnd, tenant.monthlyRent, tenant.rentHistory)
            );
      if (amount > 0) {
        charges.push({
          dueDate: joinDate,
          dueMonth: formatMonthKey(joinDate),
          amount,
          kind: "INITIAL_PRORATED",
        });
      }
    }

    // One advance bill per due date that has arrived, covering [due, nextDue).
    for (const dueDate of dueDates) {
      const next = nextMonth(dueDate.getUTCFullYear(), dueDate.getUTCMonth());
      const nextDue = dueDateUsingHistory(
        next.year,
        next.monthIndex,
        tenant.rentDueDay,
        tenant.rentDueDayHistory
      );
      const vacatesThisPeriod = Boolean(vacatedOn && vacatedOn < addDaysUtc(nextDue, -1));

      if (vacatesThisPeriod) {
        // Final partial period, honoring the proration mode (same semantics
        // as move-in): daily / full month / free.
        if (prorationMode === "next_cycle") continue;
        const amount =
          prorationMode === "full_month"
            ? Math.round(rateForDate(dueDate, tenant.monthlyRent, tenant.rentHistory))
            : Math.round(
                prorateDays(
                  dueDate,
                  vacatedOn as Date,
                  tenant.monthlyRent,
                  tenant.rentHistory
                )
              );
        if (amount > 0) {
          charges.push({
            dueDate,
            dueMonth: formatMonthKey(dueDate),
            amount,
            kind: "FINAL_PRORATED",
          });
        }
        continue;
      }

      const amount = isOneCalendarMonth(dueDate, nextDue)
        ? Math.round(rateForDate(dueDate, tenant.monthlyRent, tenant.rentHistory))
        : Math.round(
            prorateDays(
              dueDate,
              addDaysUtc(nextDue, -1),
              tenant.monthlyRent,
              tenant.rentHistory
            )
          );
      charges.push({
        dueDate,
        dueMonth: formatMonthKey(dueDate),
        amount,
        kind: "MONTHLY",
      });
    }

    return charges;
  }

  // --------------------------------------------------------------- POSTPAID
  if (dueDates.length > 0) {
    const firstDue = dueDates[0];
    // Initial period: joinedOn .. firstDue - 1 (may be empty when a tenant
    // joins exactly on the due day). How it is billed depends on the
    // property's proration mode:
    //   pro_rata_daily — per-day rate for each occupied day (default)
    //   full_month     — the full monthly rent regardless of days occupied
    //   next_cycle     — free; billing starts from the first full cycle
    const initialEnd = addDaysUtc(firstDue, -1);
    if (initialEnd >= joinDate && prorationMode !== "next_cycle") {
      const amount =
        prorationMode === "full_month"
          ? Math.round(rateForDate(joinDate, tenant.monthlyRent, tenant.rentHistory))
          : Math.round(
              prorateDays(joinDate, initialEnd, tenant.monthlyRent, tenant.rentHistory)
            );
      if (amount > 0) {
        charges.push({
          dueDate: firstDue,
          dueMonth: formatMonthKey(firstDue),
          amount,
          kind: "INITIAL_PRORATED",
        });
      }
    }

    // Full months: bill at due_i covers [due_{i-1}, due_i), priced at the rate
    // effective at the period start. When the due day was changed mid-tenancy
    // the transition period is NOT one calendar month (it can be 1 day or 55
    // days), so that one period is prorated daily instead of billed flat.
    for (let index = 1; index < dueDates.length; index += 1) {
      const periodStart = dueDates[index - 1];
      const periodEnd = dueDates[index];
      const amount = isOneCalendarMonth(periodStart, periodEnd)
        ? Math.round(rateForDate(periodStart, tenant.monthlyRent, tenant.rentHistory))
        : Math.round(
            prorateDays(
              periodStart,
              addDaysUtc(periodEnd, -1),
              tenant.monthlyRent,
              tenant.rentHistory
            )
          );
      charges.push({
        dueDate: periodEnd,
        dueMonth: formatMonthKey(periodEnd),
        amount,
        kind: "MONTHLY",
      });
    }
  }

  // Final period when the tenant has vacated: days lived since the last
  // billed period (or since joining when no bill ever fell due). It honors
  // the property's proration mode just like the initial period does:
  //   pro_rata_daily — per-day rate for the days actually lived
  //   full_month     — any partial final period bills a full month
  //   next_cycle     — partial periods are free, nothing is billed
  if (vacatedOn && vacatedOn <= asOf && prorationMode !== "next_cycle") {
    const lastBilled = dueDates.length ? dueDates[dueDates.length - 1] : joinDate;
    if (vacatedOn >= lastBilled) {
      const amount =
        prorationMode === "full_month"
          ? Math.round(rateForDate(lastBilled, tenant.monthlyRent, tenant.rentHistory))
          : Math.round(
              prorateDays(lastBilled, vacatedOn, tenant.monthlyRent, tenant.rentHistory)
            );
      if (amount > 0) {
        charges.push({
          dueDate: vacatedOn,
          dueMonth: formatMonthKey(vacatedOn),
          amount,
          kind: "FINAL_PRORATED",
        });
      }
    }
  }

  return charges;
};

export const getAccruedDueMonths = (
  joinedOn: Date,
  rentDueDay: number,
  asOfDate = new Date(),
  dueDayHistory: DueDayChange[] = []
): string[] => {
  return getAccruedDueDates(joinedOn, rentDueDay, dueDayHistory, asOfDate).map((date) =>
    formatMonthKey(date)
  );
};

export const calculateAccruedRent = (
  tenant: TenantDueInput,
  asOfDate = new Date()
): number =>
  getRentChargeSchedule(tenant, asOfDate).reduce((sum, charge) => sum + charge.amount, 0);

export const calculateTenantDueAmount = (
  tenant: TenantDueInput,
  totalPaid: number,
  openingDueAmount = 0,
  asOfDate = new Date()
): number => {
  const accruedRent = calculateAccruedRent(tenant, asOfDate);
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
