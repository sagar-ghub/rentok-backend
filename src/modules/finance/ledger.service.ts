import mongoose from "mongoose";
import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { assertPropertyAccess, getScopedPropertyIds } from "../auth/accessScope";
import { TenantModel, ITenantDocument } from "../tenants/tenants.model";
import { PropertyModel } from "../properties/properties.model";
import { PaymentModel } from "../collections/collections.model";
import { calculateTenantDueAmount, getAccruedDueMonths } from "../tenants/tenants.due";
import { TenantStatus } from "../tenants/tenants.types";
import {
  RentLedgerModel,
  IRentLedgerEntry,
  LedgerTransactionType,
} from "./ledger.model";
import { RentHistoryModel } from "./rentHistory.model";
import { DepositLedgerModel, DepositTransactionType } from "./depositLedger.model";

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
  settlementDetails: Array<{
    description: string;
    amount: number;
  }>;
}

class LedgerService {
  /**
   * Get the current running balance for a tenant from ledger
   */
  async getCurrentBalance(tenantId: string): Promise<number> {
    const lastEntry = await RentLedgerModel.findOne({ tenantId })
      .sort({ effectiveDate: -1, createdAt: -1 })
      .select("runningBalance");
    return lastEntry?.runningBalance ?? 0;
  }

  /**
   * Get tenant's full ledger with running balance
   */
  async getTenantLedger(tenantId: string): Promise<IRentLedgerEntry[]> {
    return RentLedgerModel.find({ tenantId }).sort({ effectiveDate: 1, createdAt: 1 });
  }

  /**
   * Calculate outstanding from ledger (source of truth)
   * Positive = tenant owes, Negative = credit balance
   */
  async calculateOutstanding(tenantId: string, asOfDate = new Date()): Promise<number> {
    const balance = await this.getCurrentBalance(tenantId);
    return Math.max(0, balance); // Outstanding is positive balance
  }

  /**
   * Get credit balance (negative balance = credit)
   */
  async getCreditBalance(tenantId: string): Promise<number> {
    const balance = await this.getCurrentBalance(tenantId);
    return Math.max(0, -balance); // Credit is negative balance
  }

  /**
   * Record payment with atomic ledger entries
   * Returns payment, receipt, FIFO allocations, and ledger entries
   */
  async recordPaymentWithLedger(
    payload: {
      tenantId: string;
      amount: number;
      paidOn: Date;
      mode: string;
      utr?: string;
      notes?: string;
    },
    userId: string,
    role: UserRole
  ): Promise<CollectPaymentWithLedgerResult> {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const tenant = await TenantModel.findOne({ _id: payload.tenantId, active: true }).session(session);
      if (!tenant) {
        throw new AppError("Tenant not found", 404);
      }
      await assertPropertyAccess(tenant.propertyId.toString(), userId, role);

      const paidOn = payload.paidOn instanceof Date ? payload.paidOn : new Date(payload.paidOn);
      const paidMonth = paidOn.toISOString().slice(0, 7);
      const receiptNo = `RCT-${paidMonth}-${require("uuid").v4().slice(0, 8).toUpperCase()}`;

      // Get current balance before payment
      const balanceBefore = await this.getCurrentBalance(tenant._id.toString());

      // Create payment record
      const payment = await PaymentModel.create(
        [
          {
            ...payload,
            dueMonth: paidMonth,
            paidMonth,
            paidOn,
            month: paidMonth,
            propertyId: tenant.propertyId,
            receiptNo,
            createdBy: userId,
          },
        ],
        { session }
      );

      // Calculate FIFO allocations
      const allocations = await this.calculateFIFOAllocations(
        tenant,
        payload.amount,
        paidOn,
        session
      );

      // Create ledger entries for payment and credit
      const ledgerEntries: Array<{
        type: LedgerTransactionType;
        amount: number;
        runningBalance: number;
        dueMonth?: string;
      }> = [];

      let runningBalance = balanceBefore;

      // PAYMENT entry (negative = reduces balance)
      const paymentEntryAmount = -payload.amount;
      runningBalance += paymentEntryAmount;
      const paymentLedgerEntry = await RentLedgerModel.create(
        [
          {
            tenantId: tenant._id,
            propertyId: tenant.propertyId,
            transactionType: "PAYMENT",
            amount: paymentEntryAmount,
            effectiveDate: paidOn,
            dueMonth: paidMonth,
            paymentId: payment[0]._id,
            notes: payload.notes,
            runningBalance,
            createdBy: userId,
          },
        ],
        { session }
      );
      ledgerEntries.push({
        type: "PAYMENT",
        amount: paymentEntryAmount,
        runningBalance,
        dueMonth: paidMonth,
      });

      // Check for overpayment (credit created)
      if (runningBalance < 0) {
        const creditAmount = -runningBalance;
        runningBalance = 0;
        const creditLedgerEntry = await RentLedgerModel.create(
          [
            {
              tenantId: tenant._id,
              propertyId: tenant.propertyId,
              transactionType: "CREDIT_CREATED",
              amount: creditAmount,
              effectiveDate: paidOn,
              notes: `Credit from overpayment (Receipt: ${receiptNo})`,
              runningBalance,
              createdBy: userId,
            },
          ],
          { session }
        );
        ledgerEntries.push({
          type: "CREDIT_CREATED",
          amount: creditAmount,
          runningBalance,
        });
      }

      // Update tenant's creditBalance field for quick access
      const creditBalance = runningBalance < 0 ? -runningBalance : 0;
      await TenantModel.findByIdAndUpdate(
        tenant._id,
        { $set: { creditBalance, dueAmount: Math.max(0, runningBalance) } },
        { session }
      );

      await session.commitTransaction();
      session.endSession();

      logger.info("Payment recorded with ledger", {
        tenantId: tenant._id.toString(),
        amount: payload.amount,
        receiptNo,
        balanceDue: Math.max(0, runningBalance),
        creditBalance,
        allocations: allocations.length,
      });

      return {
        payment: payment[0],
        receipt: {
          receiptNo,
          tenantName: tenant.fullName,
          amount: payload.amount,
          paidOn: paidOn.toISOString(),
          balanceDue: Math.max(0, runningBalance),
          creditBalance,
        },
        allocations,
        ledgerEntries,
      };
    } catch (error) {
      await session.abortTransaction();
      session.endSession();
      logger.error("Failed to record payment with ledger", { error, payload, userId });
      throw error;
    }
  }

  /**
   * Calculate FIFO payment allocations against outstanding rent charges
   */
  private async calculateFIFOAllocations(
    tenant: ITenantDocument,
    paymentAmount: number,
    paidOn: Date,
    session: mongoose.ClientSession
  ): Promise<PaymentAllocation[]> {
    const allocations: PaymentAllocation[] = [];
    let remainingAmount = paymentAmount;

    // Get all outstanding rent charges (RENT_CHARGE entries with positive running balance)
    // We need to find charges that haven't been fully paid
    const outstandingCharges = await RentLedgerModel.find({
      tenantId: tenant._id,
      transactionType: "RENT_CHARGE",
      effectiveDate: { $lte: paidOn },
    })
      .sort({ effectiveDate: 1, createdAt: 1 })
      .session(session);

    // Also get OPENING_BALANCE if exists
    const openingBalance = await RentLedgerModel.findOne({
      tenantId: tenant._id,
      transactionType: "OPENING_BALANCE",
    })
      .sort({ effectiveDate: 1 })
      .session(session);

    // Build a list of outstanding amounts per month
    const outstandingByMonth = new Map<string, number>();

    if (openingBalance && openingBalance.runningBalance > 0) {
      outstandingByMonth.set("OPENING", openingBalance.runningBalance);
    }

    // For each rent charge, calculate how much is still outstanding
    // This is simplified - in production you'd track each charge's paid amount
    for (const charge of outstandingCharges) {
      const monthKey = charge.dueMonth ?? "UNKNOWN";
      // Find payments already applied to this charge (simplified)
      // For now, use the running balance approach
      if (charge.runningBalance > 0) {
        const currentOutstanding = charge.runningBalance;
        const existing = outstandingByMonth.get(monthKey) ?? 0;
        outstandingByMonth.set(monthKey, existing + currentOutstanding);
      }
    }

    // Apply payment FIFO
    for (const [month, outstanding] of outstandingByMonth) {
      if (remainingAmount <= 0) break;

      const applyAmount = Math.min(remainingAmount, outstanding);
      allocations.push({
        month,
        amountApplied: applyAmount,
        type: month === "OPENING" ? "OPENING_BALANCE" : "RENT_CHARGE",
      });
      remainingAmount -= applyAmount;
    }

    // If there's remaining amount, it becomes credit (handled in caller)
    return allocations;
  }

  /**
   * Generate monthly rent charges for all active tenants (cron job)
   * Applies available credit automatically
   */
  async generateMonthlyRentCharges(asOfDate = new Date()): Promise<{
    processed: number;
    chargesCreated: number;
    creditsApplied: number;
  }> {
    const tenants = await TenantModel.find({
      active: true,
      status: TenantStatus.ACTIVE,
    }).lean();

    let processed = 0;
    let chargesCreated = 0;
    let creditsApplied = 0;

    for (const tenant of tenants) {
      try {
        const property = await PropertyModel.findById(tenant.propertyId).lean();
        if (!property || !property.active) continue;

        // Calculate due date for this month
        const dueDate = this.calculateDueDate(tenant, asOfDate);
        if (dueDate > asOfDate) continue; // Not due yet

        const dueMonth = dueDate.toISOString().slice(0, 7);

        // Check if charge already exists for this month
        const existingCharge = await RentLedgerModel.findOne({
          tenantId: tenant._id,
          transactionType: "RENT_CHARGE",
          dueMonth,
        });

        if (existingCharge) continue; // Already charged

        // Get current balance (credit if negative)
        const currentBalance = await this.getCurrentBalance(tenant._id.toString());
        const creditBalance = Math.max(0, -currentBalance);

        const session = await mongoose.startSession();
        session.startTransaction();

        try {
          let runningBalance = currentBalance;
          let chargeAmount = tenant.monthlyRent;

          // Apply credit if available
          let creditApplied = 0;
          if (creditBalance > 0) {
            creditApplied = Math.min(creditBalance, chargeAmount);
            chargeAmount -= creditApplied;
            runningBalance += creditApplied; // Credit reduces negative balance

            await RentLedgerModel.create(
              [
                {
                  tenantId: tenant._id,
                  propertyId: tenant.propertyId,
                  transactionType: "CREDIT_APPLIED",
                  amount: -creditApplied, // Negative = reduces tenant's credit
                  effectiveDate: dueDate,
                  dueMonth,
                  notes: `Credit applied to ${dueMonth} rent`,
                  runningBalance,
                  createdBy: tenant.createdBy,
                },
              ],
              { session }
            );
            creditsApplied++;
          }

          // Create rent charge for remaining amount
          if (chargeAmount > 0) {
            runningBalance += chargeAmount;
            await RentLedgerModel.create(
              [
                {
                  tenantId: tenant._id,
                  propertyId: tenant.propertyId,
                  transactionType: "RENT_CHARGE",
                  amount: chargeAmount,
                  effectiveDate: dueDate,
                  dueMonth,
                  notes: `Monthly rent for ${dueMonth}`,
                  runningBalance,
                  createdBy: tenant.createdBy,
                },
              ],
              { session }
            );
            chargesCreated++;
          }

          // Update tenant's cached fields
          const newCreditBalance = runningBalance < 0 ? -runningBalance : 0;
          const newDueAmount = Math.max(0, runningBalance);

          await TenantModel.findByIdAndUpdate(
            tenant._id,
            { $set: { creditBalance: newCreditBalance, dueAmount: newDueAmount } },
            { session }
          );

          await session.commitTransaction();
          session.endSession();
          processed++;
        } catch (error) {
          await session.abortTransaction();
          session.endSession();
          logger.error("Failed to generate rent charge", { tenantId: tenant._id, error });
        }
      } catch (error) {
        logger.error("Error processing tenant for rent charge", { tenantId: tenant._id, error });
      }
    }

    logger.info("Monthly rent charges generated", { processed, chargesCreated, creditsApplied });
    return { processed, chargesCreated, creditsApplied };
  }

  /**
   * Calculate due date for a tenant based on rentDueDay and proration mode
   */
  private calculateDueDate(tenant: ITenantDocument, asOfDate: Date): Date {
    const year = asOfDate.getUTCFullYear();
    const month = asOfDate.getUTCMonth();
    const dueDay = Math.min(tenant.rentDueDay, new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
    return new Date(Date.UTC(year, month, dueDay));
  }

  /**
   * Calculate move-out settlement
   */
  async calculateSettlement(tenantId: string, vacatedOn: Date, userId: string, role: UserRole): Promise<SettlementResult> {
    const tenant = await TenantModel.findOne({ _id: tenantId }).lean();
    if (!tenant) {
      throw new AppError("Tenant not found", 404);
    }
    await assertPropertyAccess(tenant.propertyId.toString(), userId, role);

    const outstandingRent = await this.calculateOutstanding(tenantId, vacatedOn);
    const creditBalance = await this.getCreditBalance(tenantId);
    const depositHeld = tenant.advanceAmount ?? 0;

    // Get maintenance charges for this tenant
    const maintenanceAgg = await require("../maintenance/maintenance.model").MaintenanceModel.aggregate([
      { $match: { tenantId: tenant._id, status: "resolved", servicedOn: { $lte: vacatedOn } } },
      { $group: { _id: null, total: { $sum: { $ifNull: ["$actualCost", "$estimatedCost"] } } } },
    ]);
    const maintenanceCharges = maintenanceAgg[0]?.total ?? 0;

    // For now, damage charges = 0 (would need damage assessment flow)
    const damageCharges = 0;

    const totalDeductions = outstandingRent + maintenanceCharges + damageCharges;
    const refundAmount = Math.max(0, depositHeld - totalDeductions);

    const settlementDetails = [
      { description: "Outstanding Rent", amount: outstandingRent },
      { description: "Maintenance Charges", amount: maintenanceCharges },
      { description: "Damage Charges", amount: damageCharges },
      { description: "Total Deductions", amount: totalDeductions },
      { description: "Deposit Held", amount: depositHeld },
      { description: "Credit Balance (applied)", amount: creditBalance },
      { description: "Refund Amount", amount: refundAmount },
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
      settlementDetails,
    };
  }

  /**
   * Backfill ledger for existing tenant (migration)
   */
  async backfillTenantLedger(tenantId: string): Promise<void> {
    const tenant = await TenantModel.findById(tenantId);
    if (!tenant) return;

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      let runningBalance = 0;

      // 1. OPENING_BALANCE if openingDueAmount > 0
      if (tenant.openingDueAmount > 0) {
        runningBalance += tenant.openingDueAmount;
        await RentLedgerModel.create(
          [
            {
              tenantId: tenant._id,
              propertyId: tenant.propertyId,
              transactionType: "OPENING_BALANCE",
              amount: tenant.openingDueAmount,
              effectiveDate: tenant.joinedOn,
              notes: "Opening balance on tenant creation",
              runningBalance,
              createdBy: tenant.createdBy,
            },
          ],
          { session }
        );
      }

      // 2. ADVANCE_RECEIVED if advanceAmount > 0
      if (tenant.advanceAmount > 0) {
        await DepositLedgerModel.create(
          [
            {
              tenantId: tenant._id,
              propertyId: tenant.propertyId,
              transactionType: "ADVANCE_RECEIVED",
              amount: tenant.advanceAmount,
              effectiveDate: tenant.joinedOn,
              notes: "Initial deposit received",
              runningBalance: tenant.advanceAmount,
              createdBy: tenant.createdBy,
            },
          ],
          { session }
        );
      }

      // 3. Replay all payments
      const payments = await PaymentModel.find({ tenantId: tenant._id, paidOn: { $lte: new Date() } })
        .sort({ paidOn: 1 })
        .lean();

      for (const payment of payments) {
        const paidOn = new Date(payment.paidOn);
        const paidMonth = paidOn.toISOString().slice(0, 7);

        // PAYMENT entry
        const paymentAmount = -payment.amount;
        runningBalance += paymentAmount;

        await RentLedgerModel.create(
          [
            {
              tenantId: tenant._id,
              propertyId: tenant.propertyId,
              transactionType: "PAYMENT",
              amount: paymentAmount,
              effectiveDate: paidOn,
              dueMonth: paidMonth,
              paymentId: payment._id,
              notes: payment.notes,
              runningBalance,
              createdBy: payment.createdBy,
            },
          ],
          { session }
        );

        // Check for overpayment (credit)
        if (runningBalance < 0) {
          const creditAmount = -runningBalance;
          runningBalance = 0;
          await RentLedgerModel.create(
            [
              {
                tenantId: tenant._id,
                propertyId: tenant.propertyId,
                transactionType: "CREDIT_CREATED",
                amount: creditAmount,
                effectiveDate: paidOn,
                notes: `Credit from overpayment (Receipt: ${payment.receiptNo})`,
                runningBalance,
                createdBy: payment.createdBy,
              },
            ],
            { session }
          );
        }
      }

      // 4. Generate historical RENT_CHARGE entries for past months
      // Get all accrued due months from joinedOn to now
      const accruedMonths = getAccruedDueMonths(
        tenant.joinedOn,
        tenant.rentDueDay,
        new Date(),
        tenant.rentDueDayHistory
      );

      for (const month of accruedMonths) {
        const [year, monthIndex] = month.split("-").map(Number);
        const dueDate = new Date(Date.UTC(year, monthIndex - 1, tenant.rentDueDay));

        // Skip if payment already covered this (simplified)
        const existingCharge = await RentLedgerModel.findOne({
          tenantId: tenant._id,
          transactionType: "RENT_CHARGE",
          dueMonth: month,
        }).session(session);

        if (existingCharge) continue;

        runningBalance += tenant.monthlyRent;
        await RentLedgerModel.create(
          [
            {
              tenantId: tenant._id,
              propertyId: tenant.propertyId,
              transactionType: "RENT_CHARGE",
              amount: tenant.monthlyRent,
              effectiveDate: dueDate,
              dueMonth: month,
              notes: `Monthly rent for ${month}`,
              runningBalance,
              createdBy: tenant.createdBy,
            },
          ],
          { session }
        );
      }

      // 5. Update tenant's cached fields
      const finalCreditBalance = runningBalance < 0 ? -runningBalance : 0;
      const finalDueAmount = Math.max(0, runningBalance);

      await TenantModel.findByIdAndUpdate(
        tenant._id,
        { $set: { creditBalance: finalCreditBalance, dueAmount: finalDueAmount } },
        { session }
      );

      await session.commitTransaction();
      session.endSession();

      logger.info("Tenant ledger backfilled", {
        tenantId,
        finalDueAmount,
        finalCreditBalance,
      });
    } catch (error) {
      await session.abortTransaction();
      session.endSession();
      logger.error("Failed to backfill tenant ledger", { tenantId, error });
      throw error;
    }
  }
}

export const ledgerService = new LedgerService();