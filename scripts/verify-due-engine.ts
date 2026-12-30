import { getRentChargeSchedule, calculateTenantDueAmount } from "../src/modules/tenants/tenants.due";

const d = (s: string) => new Date(s + "T00:00:00.000Z");
const show = (name: string, t: any, asOf: string, paid = 0, opening = 0) => {
  const schedule = getRentChargeSchedule(t, d(asOf));
  const due = calculateTenantDueAmount(t, paid, opening, d(asOf));
  console.log(`\n${name} (asOf ${asOf}, paid ${paid}, opening ${opening})`);
  for (const c of schedule) console.log(`  ${c.dueMonth} ${c.kind} ₹${c.amount} (due ${c.dueDate.toISOString().slice(0,10)})`);
  console.log(`  TOTAL accrued: ₹${schedule.reduce((s,c)=>s+c.amount,0)}  DUE: ₹${due}`);
};

// 1. Join on due day — no proration, first full month after 1 cycle
show("Join ON due day", { joinedOn: d("2025-07-01"), rentDueDay: 1, monthlyRent: 10000 }, "2025-10-01");
// expect: Aug=10000 (covers Jul), Sep=10000, Oct=10000 → 30000

// 2. Mid-month join, pro-rata
show("Join Jul 20, due day 15", { joinedOn: d("2025-07-20"), rentDueDay: 15, monthlyRent: 9300 }, "2025-09-15");
// expect: initial Jul20..Aug14 (12 days Jul + 14 days Aug), then Sep 15 full

// 3. full_month mode
show("full_month join Jul 20", { joinedOn: d("2025-07-20"), rentDueDay: 1, monthlyRent: 10000, prorationMode: "full_month" }, "2025-09-01");
// expect initial= 10000 at Aug 1, + Sep 1 full = 20000

// 4. next_cycle mode
show("next_cycle join Jul 20", { joinedOn: d("2025-07-20"), rentDueDay: 1, monthlyRent: 10000, prorationMode: "next_cycle" }, "2025-09-01");
// expect: no initial, Sep=10000 only → 10000

// 5. Vacate mid-cycle: final proration
show("Vacated Oct 10", { joinedOn: d("2025-07-01"), rentDueDay: 1, monthlyRent: 3100, vacatedOn: d("2025-10-10") }, "2025-12-01");
// expect Aug,Sep,Oct full (3 months) + final Oct1..Oct10 (10 days @100/day=1000)

// 6. Rent revision does NOT rewrite history
show("Rent raised Sep 5: 10000→12000", {
  joinedOn: d("2025-07-01"), rentDueDay: 1, monthlyRent: 12000,
  rentHistory: [
    { monthlyRent: 10000, effectiveFrom: d("2025-07-01") },
    { monthlyRent: 12000, effectiveFrom: d("2025-09-05") },
  ],
}, "2025-11-01");
// expect Aug(Jul@10000)=10000, Sep(Aug@10000)=10000, Oct(Sep... Sep1 period start -> rate at Sep1 = 10000? revision eff Sep5 → Oct bill (covers Sep) at 10000, Nov bill (covers Oct, start Oct1 ≥ Sep5) = 12000

// 7. Overpayment → due 0 (credit = 5000 held)
show("Paid 15000 vs 10000 accrued", { joinedOn: d("2025-07-01"), rentDueDay: 1, monthlyRent: 10000 }, "2025-08-15", 15000);

// 8. Feb boundary proration
show("Join Feb 20 2026 (28d month)", { joinedOn: d("2026-02-20"), rentDueDay: 1, monthlyRent: 2800 }, "2026-03-01");
// expect initial Feb20..Feb28 = 9 days @100 = 900, Mar 1 bill... wait Mar1 covers Feb period: initial = Feb20..Feb28 (900) at Mar1. asOf Mar1 → due dates Mar1 only → initial 900. TOTAL 900

// ===========================================================================
// ASSERTED SCENARIOS — the script exits non-zero if any expectation breaks.
// ===========================================================================
let failures = 0;
const total = (t: any, asOf: string) =>
  getRentChargeSchedule(t, d(asOf)).reduce((s, c) => s + c.amount, 0);
const expect = (name: string, actual: number, expected: number, tol = 1) => {
  const pass = Math.abs(actual - expected) <= tol;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}: ${actual} (expected ${expected})`);
  if (!pass) failures += 1;
};

// --- postpaid (arrears) regression locks
expect("postpaid join on due day, 3 cycles", total({ joinedOn: d("2025-07-01"), rentDueDay: 1, monthlyRent: 10000 }, "2025-10-01"), 30000);
expect("postpaid next_cycle no initial", total({ joinedOn: d("2025-07-20"), rentDueDay: 1, monthlyRent: 10000, prorationMode: "next_cycle" }, "2025-09-01"), 10000);
expect("postpaid vacate Oct 10 final 10d", total({ joinedOn: d("2025-07-01"), rentDueDay: 1, monthlyRent: 3100, vacatedOn: d("2025-10-10") }, "2025-12-01"), 10300);

// --- prepaid (advance) scenarios
// join ON due day: full month due the same day
expect("prepaid join on due day, due immediately", total({ billingMode: "prepaid", joinedOn: d("2025-07-01"), rentDueDay: 1, monthlyRent: 10000 }, "2025-07-01"), 10000);
expect("prepaid 4 cycles by Oct 1", total({ billingMode: "prepaid", joinedOn: d("2025-07-01"), rentDueDay: 1, monthlyRent: 10000 }, "2025-10-01"), 40000);
// mid-month join: stub period due immediately on joining (12 days of July @ 10000/31)
expect("prepaid stub due on join day", total({ billingMode: "prepaid", joinedOn: d("2025-07-20"), rentDueDay: 1, monthlyRent: 10000 }, "2025-07-20"), Math.round((12 * 10000) / 31));
expect("prepaid stub + Aug + Sep", total({ billingMode: "prepaid", joinedOn: d("2025-07-20"), rentDueDay: 1, monthlyRent: 10000 }, "2025-09-01"), Math.round((12 * 10000) / 31) + 20000);
// modes
expect("prepaid full_month stub = full rent", total({ billingMode: "prepaid", joinedOn: d("2025-07-20"), rentDueDay: 1, monthlyRent: 10000, prorationMode: "full_month" }, "2025-07-20"), 10000);
expect("prepaid next_cycle stub free", total({ billingMode: "prepaid", joinedOn: d("2025-07-20"), rentDueDay: 1, monthlyRent: 10000, prorationMode: "next_cycle" }, "2025-07-31"), 0);
expect("prepaid next_cycle first bill Aug 1", total({ billingMode: "prepaid", joinedOn: d("2025-07-20"), rentDueDay: 1, monthlyRent: 10000, prorationMode: "next_cycle" }, "2025-08-01"), 10000);
// vacate mid-period: final period prorated [Oct 1, Oct 10] = 10 days @ 100
expect("prepaid vacate Oct 10", total({ billingMode: "prepaid", joinedOn: d("2025-07-01"), rentDueDay: 1, monthlyRent: 3100, vacatedOn: d("2025-10-10") }, "2025-12-01"), 3 * 3100 + 1000);
// vacate on the period's last day = full month, no extra
expect("prepaid vacate on period last day", total({ billingMode: "prepaid", joinedOn: d("2025-07-01"), rentDueDay: 1, monthlyRent: 3100, vacatedOn: d("2025-07-31") }, "2025-09-01"), 3100);
// join and vacate inside the stub period
expect("prepaid vacate during stub", total({ billingMode: "prepaid", joinedOn: d("2025-07-20"), rentDueDay: 1, monthlyRent: 3100, vacatedOn: d("2025-07-24") }, "2025-09-01"), 500);
// rent revision only affects periods starting on/after it
expect("prepaid rent revision forward-only", total({
  billingMode: "prepaid", joinedOn: d("2025-07-01"), rentDueDay: 1, monthlyRent: 12000,
  rentHistory: [
    { monthlyRent: 10000, effectiveFrom: d("2025-07-01") },
    { monthlyRent: 12000, effectiveFrom: d("2025-09-05") },
  ],
}, "2025-10-01"), 10000 + 10000 + 10000 + 12000);

if (failures > 0) {
  console.error(`\n${failures} assertion(s) FAILED`);
  process.exit(1);
}
console.log("\nAll asserted scenarios passed.");
