import crypto from "crypto";
import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { assertPropertyAccess } from "../auth/accessScope";
import { TenantModel, ITenantDocument } from "../tenants/tenants.model";
import { PaymentModel } from "../collections/collections.model";
import {
  calculateTenantDueAmount,
  formatMonthKey,
  getRentChargeSchedule,
  RentCharge,
} from "../tenants/tenants.due";
import { TenantStatus } from "../tenants/tenants.types";
import {
  RentLedgerModel,
  IRentLedgerEntry,
  LedgerTransactionType,
} from "./ledger.model";
import { DepositLedgerModel } from "./depositLedger.model";

/**
 * True iff the error is purely duplicate-key (E11000). Mongoose/driver
 * bulk-write errors expose per-write codes at either `w.code` or `w.err.code`
 * depending on version, so check both.
 */
function isOnlyDuplicateKeyError(error: unknown): boolean {
  const e = error as {
    code?: number;
    writeErrors?: Array<{ code?: number; err?: { code?: number } }>;
  };
  if (e?.code === 11000) return true;
  return (
    Array.isArray(e?.writeErrors) &&
    e.writeErrors.length > 0 &&
    e.writeErrors.every((w) => (w?.code ?? w?.err?.code) === 11000)
  );
}

export interface PaymentAllocation {
  month: string; // YYYY-MM
  amountApplied: number;
  type: "RENT_CHARGE" | "CREDIT_APPLIED" | "OPENING_BALANCE";
}

export interface CollectPaymentWithLedgerResult {
  payment: any;
  receipt: {
    receiptNo: string;
    tenantName?: string;
    amount?: number;
    paidOn?: string;
    balanceDue: number;
    creditBalance: number;
  };
  allocations: PaymentAllocation[];
  ledgerEntries: Array<{
    type: LedgerTransactionType;
    amount: number;
    runningBalance: number;
    dueMonth?: string;
  }>;
}

export interface SettlementResult {
  tenantId: string;
  tenantName: string;
  vacatedOn: Date;
  outstandingRent: number;
  depositHeld: number;
  creditBalance: number;
  maintenanceCharges: number;
  damageCharges: number;
  refundAmount: number;
  netPayableByTenant: number;
  settlementDetails: Array<{
    description: string;
    amount: number;
  }>;
}

/**
 * Ledger invariants after this rewrite:
 *  - A tenant's balance is ALWAYS the SUM of their ledger entry amounts
 *    (positive = tenant owes, negative = credit). We never trust a stored
 *    runningBalance for math — it's recomputed for display only. This makes
 *    backdated payments, concurrent writes, and partial failures self-healing.
 *  - Credit is simply a negative balance. No CREDIT_CREATED/CREDIT_APPLIED
 *    entries are written (the old design zeroed the balance and destroyed
 *    credit permanently).
 *  - RENT_CHARGE entries are generated from getRentChargeSchedule — the exact
 *    same formula used for the on-the-fly due calculation — keyed by
 *    (dueMonth, chargeKind), so the two systems can never disagree and
 *    syncing is idempotent.
 */
class LedgerService {
  /** Sum-based balance. Positive = owes, negative = credit. */
  async getCurrentBalance(tenantId: string, asOfDate?: Date): Promise<number> {
    const tenant = await TenantModel.findById(tenantId);
    if (!tenant) return 0;
    return this.computeBalance(tenant, asOfDate);
  }

  private async computeBalance(tenant: ITenantDocument, asOfDate?: Date): Promise<number> {
    const match: Record<string, unknown> = { tenantId: tenant._id };
    if (asOfDate) {
      match.effectiveDate = { $lte: asOfDate };
    }
    const agg = await RentLedgerModel.aggregate<{ total: number }>([
      { $match: match },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]);
    return agg[0]?.total ?? 0;
  }

  /**
   * Full ledger with running balances recomputed in chronological order so
   * the statement is always internally consistent.
   */
  async getTenantLedger(tenantId: string): Promise<IRentLedgerEntry[]> {
    const tenant = await TenantModel.findById(tenantId);
    if (tenant) {
      await this.syncRentCharges(tenant);
    }
    const entries = await RentLedgerModel.find({ tenantId }).sort({
      effectiveDate: 1,
      createdAt: 1,
    });
    let running = 0;
    for (const entry of entries) {
      running += entry.amount;
      entry.runningBalance = running;
    }
    return entries;
  }

  async calculateOutstanding(tenantId: string, asOfDate = new Date()): Promise<number> {
    const tenant = await TenantModel.findById(tenantId);
    if (!tenant) return 0;
    await this.syncRentCharges(tenant, asOfDate);
    const balance = await this.computeBalance(tenant, asOfDate);
    return Math.max(0, balance);
  }

  async getCreditBalance(tenantId: string): Promise<number> {
    const tenant = await TenantModel.findById(tenantId);
    if (!tenant) return 0;
    await this.syncRentCharges(tenant);
    const balance = await this.computeBalance(tenant);
    return Math.max(0, -balance);
  }

  /**
   * Idempotently make sure the tenant's ledger contains the OPENING_BALANCE
   * entry and every RENT_CHARGE the accrual schedule says has fallen due.
   */
  async syncRentCharges(tenant: ITenantDocument, asOfDate = new Date()): Promise<void> {
    // Opening balance (once)
    if ((tenant.openingDueAmount ?? 0) > 0) {
      const hasOpening = await RentLedgerModel.exists({
        tenantId: tenant._id,
        transactionType: "OPENING_BALANCE",
      });
      if (!hasOpening) {
        try {
          await RentLedgerModel.create({
            tenantId: tenant._id,
            propertyId: tenant.propertyId,
            transactionType: "OPENING_BALANCE",
            amount: tenant.openingDueAmount,
            effectiveDate: tenant.joinedOn,
            notes: "Opening balance on tenant creation",
            runningBalance: 0,
            createdBy: tenant.createdBy,
          });
        } catch (error) {
          // E11000 = a concurrent sync won the race; the unique partial index
          // on (tenantId, OPENING_BALANCE) guarantees exactly one row.
          if ((error as { code?: number }).code !== 11000) throw error;
        }
      }
    }

    const schedule = getRentChargeSchedule(tenant, asOfDate);
    if (!schedule.length) return;

    const existing = await RentLedgerModel.find({
      tenantId: tenant._id,
      transactionType: "RENT_CHARGE",
    }).select("dueMonth chargeKind");
    const existingKeys = new Set(
      existing.map((entry) => `${entry.dueMonth}:${entry.chargeKind ?? "MONTHLY"}`)
    );

    const missing = schedule.filter(
      (charge) => !existingKeys.has(`${charge.dueMonth}:${charge.kind}`)
    );
    if (!missing.length) return;

    // ordered:false + swallowing E11000 makes concurrent syncs safe: the
    // unique partial index on (tenantId, dueMonth, chargeKind) rejects any
    // charge a parallel sync already inserted, and the rest still insert.
    await RentLedgerModel.insertMany(
      missing.map((charge: RentCharge) => ({
        tenantId: tenant._id,
        propertyId: tenant.propertyId,
        transactionType: "RENT_CHARGE" as const,
        amount: charge.amount,
        effectiveDate: charge.dueDate,
        dueMonth: charge.dueMonth,
        chargeKind: charge.kind,
        notes:
          charge.kind === "MONTHLY"
            ? `Monthly rent for ${charge.dueMonth}`
            : charge.kind === "INITIAL_PRORATED"
              ? `Prorated rent (move-in) for ${charge.dueMonth}`
              : `Prorated rent (move-out) for ${charge.dueMonth}`,
        runningBalance: 0,
        createdBy: tenant.createdBy,
      })),
      { ordered: false }
    ).catch((error: unknown) => {
      if (!isOnlyDuplicateKeyError(error)) throw error;
    });
  }

  /** Refresh the cached dueAmount/creditBalance fields on the tenant doc. */
  private async refreshTenantCachedBalance(tenant: ITenantDocument): Promise<number> {
    const balance = await this.computeBalance(tenant);
    await TenantModel.findByIdAndUpdate(tenant._id, {
      $set: {
        dueAmount: Math.max(0, Math.round(balance)),
        creditBalance: Math.max(0, Math.round(-balance)),
      },
    });
    return balance;
  }

  /**
   * Record a payment: sync charges first so the payment lands against real
   * outstanding amounts, then write the Payment + PAYMENT ledger entry.
   */
  async recordPaymentWithLedger(
    payload: {
      tenantId: string;
      amount: number;
      paidOn: Date;
      mode: string;
      utr?: string;
      notes?: string;
      dueMonth?: string;
    },
    userId: string,
    role: UserRole
  ): Promise<CollectPaymentWithLedgerResult> {
    const tenant = await TenantModel.findOne({ _id: payload.tenantId });
    if (!tenant) {
      throw new AppError("Tenant not found", 404);
    }
    await assertPropertyAccess(tenant.propertyId.toString(), userId, role);

    const paidOn = payload.paidOn instanceof Date ? payload.paidOn : new Date(payload.paidOn);
    const paidMonth = formatMonthKey(paidOn);
    // "Which month is this payment for" — honor the client's dueMonth when
    // provided (paying January rent in February must count against January).
    const dueMonth = payload.dueMonth ?? paidMonth;
    const receiptNo = `RCT-${paidMonth}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    await this.syncRentCharges(tenant);

    const payment = await PaymentModel.create({
      tenantId: payload.tenantId,
      amount: payload.amount,
      mode: payload.mode,
      utr: payload.utr,
      notes: payload.notes,
      dueMonth,
      paidMonth,
      paidOn,
      month: dueMonth,
      propertyId: tenant.propertyId,
      receiptNo,
      createdBy: userId,
    });

    let allocations: PaymentAllocation[];
    try {
      // A payment explicitly FOR a month is allocated to that month; only
      // undirected payments are spread FIFO across outstanding months.
      allocations = payload.dueMonth
        ? [{ month: payload.dueMonth, amountApplied: payload.amount, type: "RENT_CHARGE" }]
        : await this.calculateFIFOAllocations(tenant, payload.amount, paidOn);
      // Persist them so payment lists can show "which months this covered"
      payment.allocations = allocations;
      await payment.save();

      const balanceAfter =
        (await this.computeBalance(tenant)) - payload.amount;

      await RentLedgerModel.create({
        tenantId: tenant._id,
        propertyId: tenant.propertyId,
        transactionType: "PAYMENT",
        amount: -payload.amount,
        effectiveDate: paidOn,
        dueMonth,
        paymentId: payment._id,
        notes: payload.notes,
        runningBalance: balanceAfter,
        createdBy: userId,
      });
    } catch (error) {
      // Compensation: a Payment without its ledger entry makes the two
      // balance systems disagree permanently — roll back our own insert.
      await PaymentModel.deleteOne({ _id: payment._id }).catch(() => undefined);
      throw error;
    }

    const balance = await this.refreshTenantCachedBalance(tenant);
    const balanceDue = Math.max(0, Math.round(balance));
    const creditBalance = Math.max(0, Math.round(-balance));

    logger.info("Payment recorded with ledger", {
      tenantId: tenant._id.toString(),
      amount: payload.amount,
      receiptNo,
      balanceDue,
      creditBalance,
      allocations: allocations.length,
    });

    return {
      payment,
      receipt: {
        receiptNo,
        tenantName: tenant.fullName,
        amount: payload.amount,
        paidOn: paidOn.toISOString(),
        balanceDue,
        creditBalance,
      },
      allocations,
      ledgerEntries: [
        {
          type: "PAYMENT",
          amount: -payload.amount,
          runningBalance: balance,
          dueMonth,
        },
      ],
    };
  }

  /**
   * FIFO allocation: outstanding per month = that month's charge minus the
   * payments already applied to earlier months (chronological walk).
   */
  private async calculateFIFOAllocations(
    tenant: ITenantDocument,
    paymentAmount: number,
    paidOn: Date
  ): Promise<PaymentAllocation[]> {
    // Build the chronological list of charges (opening balance first)
    const buckets: Array<{ month: string; amount: number; type: PaymentAllocation["type"] }> = [];
    if ((tenant.openingDueAmount ?? 0) > 0) {
      buckets.push({ month: "OPENING", amount: tenant.openingDueAmount, type: "OPENING_BALANCE" });
    }
    for (const charge of getRentChargeSchedule(tenant, paidOn)) {
      buckets.push({ month: charge.dueMonth, amount: charge.amount, type: "RENT_CHARGE" });
    }

    // Total already paid before this payment
    const paidAgg = await PaymentModel.aggregate<{ total: number }>([
      { $match: { tenantId: tenant._id } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]);
    // The current payment has already been inserted by the caller in some
    // paths; tolerate both by subtracting it when present.
    let previouslyPaid = Math.max(0, (paidAgg[0]?.total ?? 0) - paymentAmount);

    const allocations: PaymentAllocation[] = [];
    let remaining = paymentAmount;
    for (const bucket of buckets) {
      let open = bucket.amount;
      if (previouslyPaid > 0) {
        const consumed = Math.min(previouslyPaid, open);
        open -= consumed;
        previouslyPaid -= consumed;
      }
      if (open <= 0) continue;
      if (remaining <= 0) break;
      const applied = Math.min(remaining, open);
      allocations.push({ month: bucket.month, amountApplied: applied, type: bucket.type });
      remaining -= applied;
    }
    return allocations;
  }

  /**
   * Generate monthly rent charges for all active tenants. Called by the daily
   * scheduler in server.ts (and lazily from reads/payments via syncRentCharges).
   */
  async generateMonthlyRentCharges(asOfDate = new Date()): Promise<{
    processed: number;
    errors: number;
  }> {
    const tenants = await TenantModel.find({
      active: true,
      status: TenantStatus.ACTIVE,
    });

    let processed = 0;
    let errors = 0;
    for (const tenant of tenants) {
      try {
        await this.syncRentCharges(tenant, asOfDate);
        await this.refreshTenantCachedBalance(tenant);
        processed += 1;
      } catch (error) {
        errors += 1;
        logger.error("Error processing tenant for rent charge", {
          tenantId: tenant._id,
          error,
        });
      }
    }

    logger.info("Monthly rent charges generated", { processed, errors });
    return { processed, errors };
  }

  /**
   * Move-out settlement as of a (possibly hypothetical) vacate date. Computed
   * from the accrual schedule directly — nothing is persisted.
   */
  async calculateSettlement(
    tenantId: string,
    vacatedOn: Date,
    userId: string,
    role: UserRole
  ): Promise<SettlementResult> {
    const tenant = await TenantModel.findOne({ _id: tenantId }).lean();
    if (!tenant) {
      throw new AppError("Tenant not found", 404);
    }
    await assertPropertyAccess(tenant.propertyId.toString(), userId, role);

    const paidAgg = await PaymentModel.aggregate<{ total: number }>([
      // All payments count — tenants often settle dues days AFTER moving out,
      // and excluding those would deduct already-paid rent from the deposit.
      { $match: { tenantId: tenant._id } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]);
    const totalPaid = paidAgg[0]?.total ?? 0;

    const asIfVacated = { ...tenant, vacatedOn };
    const outstandingRent = calculateTenantDueAmount(
      asIfVacated,
      totalPaid,
      tenant.openingDueAmount ?? 0,
      vacatedOn
    );
    const accrued =
      getRentChargeSchedule(asIfVacated, vacatedOn).reduce((sum, c) => sum + c.amount, 0) +
      (tenant.openingDueAmount ?? 0);
    const creditBalance = Math.max(0, Math.round(totalPaid - accrued));

    const depositHeld = tenant.securityDeposit ?? tenant.advanceAmount ?? 0;

    // Maintenance: only count real, resolved costs — estimates are not spend.
    const { MaintenanceModel } = await import("../maintenance/maintenance.model");
    const maintenanceAgg = await MaintenanceModel.aggregate<{ total: number }>([
      {
        $match: {
          tenantId: tenant._id,
          status: "resolved",
          servicedOn: { $lte: vacatedOn },
          actualCost: { $gt: 0 },
        },
      },
      { $group: { _id: null, total: { $sum: "$actualCost" } } },
    ]);
    const maintenanceCharges = maintenanceAgg[0]?.total ?? 0;

    const damageCharges = 0;
    const totalDeductions = outstandingRent + maintenanceCharges + damageCharges;
    // Credit the tenant holds is theirs: it adds to what must be returned.
    const net = depositHeld + creditBalance - totalDeductions;
    const refundAmount = Math.max(0, net);
    const netPayableByTenant = Math.max(0, -net);

    const settlementDetails = [
      { description: "Outstanding Rent", amount: outstandingRent },
      { description: "Maintenance Charges", amount: maintenanceCharges },
      { description: "Damage Charges", amount: damageCharges },
      { description: "Total Deductions", amount: totalDeductions },
      { description: "Deposit Held", amount: depositHeld },
      { description: "Credit Balance (applied)", amount: creditBalance },
      { description: "Refund Amount", amount: refundAmount },
      { description: "Payable by Tenant", amount: netPayableByTenant },
    ];

    return {
      tenantId: tenant._id.toString(),
      tenantName: tenant.fullName,
      vacatedOn,
      outstandingRent,
      depositHeld,
      creditBalance,
      maintenanceCharges,
      damageCharges,
      refundAmount,
      netPayableByTenant,
      settlementDetails,
    };
  }

  /**
   * Rebuild a tenant's ledger from scratch (idempotent): wipe and replay
   * opening balance, scheduled rent charges, and payments in order. Used
   * after payment edits.
   */
  async rebuildTenantLedger(tenantId: string): Promise<void> {
    const tenant = await TenantModel.findById(tenantId);
    if (!tenant) return;

    await RentLedgerModel.deleteMany({ tenantId: tenant._id });
    await DepositLedgerModel.deleteMany({
      tenantId: tenant._id,
      transactionType: "ADVANCE_RECEIVED",
    });

    type PendingEntry = {
      transactionType: LedgerTransactionType;
      amount: number;
      effectiveDate: Date;
      dueMonth?: string;
      chargeKind?: RentCharge["kind"];
      paymentId?: unknown;
      notes?: string;
      createdBy: unknown;
    };
    const pending: PendingEntry[] = [];

    if ((tenant.openingDueAmount ?? 0) > 0) {
      pending.push({
        transactionType: "OPENING_BALANCE",
        amount: tenant.openingDueAmount,
        effectiveDate: tenant.joinedOn,
        notes: "Opening balance on tenant creation",
        createdBy: tenant.createdBy,
      });
    }

    for (const charge of getRentChargeSchedule(tenant)) {
      pending.push({
        transactionType: "RENT_CHARGE",
        amount: charge.amount,
        effectiveDate: charge.dueDate,
        dueMonth: charge.dueMonth,
        chargeKind: charge.kind,
        notes: `Rent for ${charge.dueMonth}`,
        createdBy: tenant.createdBy,
      });
    }

    const payments = await PaymentModel.find({ tenantId: tenant._id })
      .sort({ paidOn: 1 })
      .lean();
    for (const payment of payments) {
      const paidOn = new Date(payment.paidOn);
      pending.push({
        transactionType: "PAYMENT",
        amount: -payment.amount,
        effectiveDate: paidOn,
        dueMonth: payment.dueMonth ?? formatMonthKey(paidOn),
        paymentId: payment._id,
        notes: payment.notes,
        createdBy: payment.createdBy,
      });
    }

    pending.sort((a, b) => a.effectiveDate.getTime() - b.effectiveDate.getTime());
    let running = 0;
    const docs = pending.map((entry) => {
      running += entry.amount;
      return {
        ...entry,
        tenantId: tenant._id,
        propertyId: tenant.propertyId,
        runningBalance: running,
      };
    });
    if (docs.length) {
      // ordered:false + E11000 swallow: a concurrent lazy syncRentCharges may
      // insert a RENT_CHARGE between our deleteMany and this replay; the
      // unique partial index rejects only that row (identical amount/month),
      // and every other entry — including PAYMENTs — still lands.
      await RentLedgerModel.insertMany(docs, { ordered: false }).catch(
        (error: unknown) => {
          if (!isOnlyDuplicateKeyError(error)) throw error;
        }
      );
    }

    if ((tenant.advanceAmount ?? 0) > 0) {
      await DepositLedgerModel.create({
        tenantId: tenant._id,
        propertyId: tenant.propertyId,
        transactionType: "ADVANCE_RECEIVED",
        amount: tenant.advanceAmount,
        effectiveDate: tenant.joinedOn,
        notes: "Initial deposit received",
        runningBalance: tenant.advanceAmount,
        createdBy: tenant.createdBy,
      });
    }

    await this.refreshTenantCachedBalance(tenant);

    logger.info("Tenant ledger rebuilt", {
      tenantId,
      entries: docs.length,
      finalBalance: running,
    });
  }

  /** Back-compat alias (old name) — same idempotent rebuild. */
  async backfillTenantLedger(tenantId: string): Promise<void> {
    return this.rebuildTenantLedger(tenantId);
  }
}

export const ledgerService = new LedgerService();
