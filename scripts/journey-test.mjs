/**
 * End-to-end user-journey dry run against a locally running API
 * (scripts/dry-run-boot.ts). Simulates owner / caretaker / admin journeys
 * with date, money and payment edge cases, and verifies the numbers
 * independently (its own proration math, not the server's).
 *
 *   node scripts/journey-test.mjs
 *
 * Note on hosts: the auth rate limiter allows 10 auth calls / 15 min / IP.
 * We spread auth traffic across 127.0.0.1 and ::1 to stay under it.
 */
const HOST_A = "http://127.0.0.1:5050";
const HOST_B = "http://[::1]:5050";

let passed = 0;
let failed = 0;
const failures = [];

const ok = (name, cond, detail = "") => {
  if (cond) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    failures.push(`${name} ${detail}`);
    console.log(`  FAIL  ${name}  ${detail}`);
  }
};

const approx = (a, b, tol = 2) => Math.abs(a - b) <= tol;

const api = async (base, method, path, { token, body } = {}) => {
  const res = await fetch(`${base}/api/v1${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  const text = await res.text();
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, body: json };
};

const apiRaw = async (base, path, token) => {
  const res = await fetch(`${base}/api/v1${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, buf, type: res.headers.get("content-type") };
};

// dig a key out of the sendSuccess envelope ({success, message, ...data})
const dig = (body, key) => body?.[key] ?? body?.data?.[key];

// ---- independent money math (arrears convention, per-day per-calendar-month) ----
const dim = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); // days in month, m 0-based
const D = (s) => new Date(`${s}T00:00:00.000Z`);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

/** First due strictly AFTER joinedOn unless joinedOn falls exactly on due day. */
const firstDue = (joined, dueDay) => {
  const y = joined.getUTCFullYear();
  const m = joined.getUTCMonth();
  const clamp = (yy, mm) => Math.min(dueDay, dim(yy, mm));
  let cand = new Date(Date.UTC(y, m, clamp(y, m)));
  if (cand < joined) cand = new Date(Date.UTC(y, m + 1, clamp(y, m + 1)));
  return cand;
};

/** Pro-rata charge for [joined, firstDueDate) at each month's daily rate. */
const prorata = (rent, joined, firstDueDate) => {
  let total = 0;
  for (let d = joined; d < firstDueDate; d = addDays(d, 1)) {
    total += rent / dim(d.getUTCFullYear(), d.getUTCMonth());
  }
  return total;
};

const countMonthlyDues = (firstDueDate, dueDay, asOf) => {
  let n = 0;
  let y = firstDueDate.getUTCFullYear();
  let m = firstDueDate.getUTCMonth();
  for (;;) {
    const d = new Date(Date.UTC(y, m, Math.min(dueDay, dim(y, m))));
    if (d > asOf) break;
    n += 1;
    m += 1;
    if (m > 11) { m = 0; y += 1; }
  }
  return n;
};

const NOW = new Date(); // server runs on same clock

const main = async () => {
  console.log("\n== Phase 1: auth journeys ==");

  // Owner 1 register (raw 10-digit phone)
  let r = await api(HOST_A, "POST", "/auth/register", {
    body: { name: "Owner One", phone: "9876500001", password: "Passw0rd!123" },
  });
  ok("owner1 register 201/200", r.status === 200 || r.status === 201, `got ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);

  // Login using a DIFFERENT formatting of the same phone (normalization)
  r = await api(HOST_A, "POST", "/auth/login", {
    body: { phone: "+91 98765 00001".replace(/ /g, ""), password: "Passw0rd!123" },
  });
  ok("owner1 login with +91 variant", r.status === 200, `got ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  const owner1 = {
    access: dig(r.body, "accessToken") ?? dig(r.body, "token") ?? dig(r.body, "tokens")?.accessToken,
    refresh: dig(r.body, "refreshToken") ?? dig(r.body, "tokens")?.refreshToken,
  };
  ok("owner1 tokens issued", Boolean(owner1.access && owner1.refresh), JSON.stringify(Object.keys(r.body)));

  // Attempted privilege escalation: register as admin
  r = await api(HOST_A, "POST", "/auth/register", {
    body: { name: "Evil Admin", phone: "9876500002", password: "Passw0rd!123", role: "admin" },
  });
  const escRole = dig(r.body, "user")?.role ?? dig(r.body, "role");
  ok("register role=admin is not honored", r.status >= 400 || escRole === "owner", `status ${r.status} role ${escRole}`);

  // Wrong password
  r = await api(HOST_A, "POST", "/auth/login", { body: { phone: "9876500001", password: "wrong-pass-123" } });
  ok("wrong password rejected 401", r.status === 401, `got ${r.status}`);

  // /auth/me
  r = await api(HOST_A, "GET", "/auth/me", { token: owner1.access });
  ok("GET /auth/me works", r.status === 200 && (dig(r.body, "user")?.role === "owner"), JSON.stringify(r.body).slice(0, 200));

  console.log("\n== Phase 2: properties ==");
  const mkProp = async (p) => {
    const res = await api(HOST_A, "POST", "/properties", { token: owner1.access, body: p });
    return { res, id: dig(res.body, "property")?._id ?? dig(res.body, "property")?.id };
  };
  const p1 = await mkProp({ name: "Green Flat", address: "12 MG Road, Indore", type: "flat", prorationMode: "pro_rata_daily", graceDays: 3, totalBeds: 10 });
  ok("create property P1 (pro_rata_daily)", Boolean(p1.id), JSON.stringify(p1.res.body).slice(0, 200));
  const p2 = await mkProp({ name: "Sunrise Hostel", address: "45 Station Rd, Indore", type: "hostels", prorationMode: "full_month", totalBeds: 2 });
  ok("create property P2 (full_month, 2 beds)", Boolean(p2.id));
  const p3 = await mkProp({ name: "Lake Villa", address: "7 Lake View, Bhopal", type: "villa", prorationMode: "next_cycle" });
  ok("create property P3 (next_cycle)", Boolean(p3.id));

  r = await api(HOST_A, "GET", `/properties/${p1.id}`, { token: owner1.access });
  const p1doc = dig(r.body, "property");
  ok("GET property returns prorationMode+graceDays", p1doc?.prorationMode === "pro_rata_daily" && p1doc?.graceDays === 3, JSON.stringify(p1doc ?? {}).slice(0, 200));

  console.log("\n== Phase 3: tenants + accrual math (dates/money) ==");
  const mkTenant = async (t) => {
    const res = await api(HOST_A, "POST", "/tenants", { token: owner1.access, body: t });
    return { res, id: dig(res.body, "tenant")?._id ?? dig(res.body, "tenant")?.id };
  };
  const outstanding = async (id) => {
    const res = await api(HOST_A, "GET", `/tenants/${id}/outstanding`, { token: owner1.access });
    return dig(res.body, "outstanding");
  };
  const credit = async (id) => {
    const res = await api(HOST_A, "GET", `/tenants/${id}/credit`, { token: owner1.access });
    return dig(res.body, "creditBalance");
  };
  const ledgerEntries = async (id) => {
    const res = await api(HOST_A, "GET", `/tenants/${id}/ledger`, { token: owner1.access });
    const l = dig(res.body, "ledger");
    return Array.isArray(l) ? l : l?.entries ?? l?.ledger ?? [];
  };

  // T_A: joined exactly on due day → no proration. 3 monthly charges by Dec 26.
  const tA = await mkTenant({ fullName: "Tenant Alpha", fullAddress: "12 MG Road, Indore", phone: "9876510001", propertyId: p1.id, monthlyRent: 9000, rentDueDay: 15, joinedOn: "2026-10-15", securityDeposit: 18000 });
  ok("create T_A", Boolean(tA.id), JSON.stringify(tA.res.body).slice(0, 300));
  let due = await outstanding(tA.id);
  ok("T_A due = 18000 (arrears: Nov 15 + Dec 15 bills; Dec15-Jan14 bills on Jan 15)", approx(due, 18000), `got ${due}`);

  // T_B: joined 2026-11-20, due day 15 → prorated Nov20..Dec14 + Dec15 charge
  const tB = await mkTenant({ fullName: "Tenant Beta", fullAddress: "12 MG Road, Indore", phone: "9876510002", propertyId: p1.id, monthlyRent: 6000, rentDueDay: 15, joinedOn: "2026-11-20", securityDeposit: 12000 });
  const expB = prorata(6000, D("2026-11-20"), D("2026-12-15")); // billed on Dec 15 (arrears)
  due = await outstanding(tB.id);
  ok(`T_B due ≈ ${expB.toFixed(2)} (initial pro-rata Nov20→Dec14 billed Dec 15)`, approx(due, expB), `got ${due}`);

  // T_C on full_month property: initial charge = full rent regardless of join date
  const tC = await mkTenant({ fullName: "Tenant Gamma", fullAddress: "45 Station Rd, Indore", phone: "9876510003", propertyId: p2.id, monthlyRent: 8000, rentDueDay: 5, joinedOn: "2026-12-20", securityDeposit: 8000 });
  due = await outstanding(tC.id);
  ok("T_C (full_month) due = 0 today (full first month bills on Jan 5)", approx(due, 0), `got ${due}`);

  // T_D on next_cycle property: no initial charge; Dec 10 monthly only
  const tD = await mkTenant({ fullName: "Tenant Delta", fullAddress: "7 Lake View, Bhopal", phone: "9876510004", propertyId: p3.id, monthlyRent: 5000, rentDueDay: 10, joinedOn: "2026-12-01", securityDeposit: 5000 });
  due = await outstanding(tD.id);
  ok("T_D (next_cycle) due = 0 (no initial charge; first bill Jan 10)", approx(due, 0), `got ${due}`);

  // T_E: long-stay tenant for payment + vacate + settlement flows
  const tE = await mkTenant({ fullName: "Tenant Echo", fullAddress: "12 MG Road, Indore", phone: "9876510005", propertyId: p1.id, monthlyRent: 3000, rentDueDay: 10, joinedOn: "2026-09-10", securityDeposit: 10000 });
  due = await outstanding(tE.id);
  ok("T_E due = 9000 (arrears bills Oct/Nov/Dec 10)", approx(due, 9000), `got ${due}`);

  // T_F: rentDueDay 31 → must clamp in 30-day months, must not hang/skip
  const tF = await mkTenant({ fullName: "Tenant Foxtrot", fullAddress: "12 MG Road, Indore", phone: "9876510006", propertyId: p1.id, monthlyRent: 3100, rentDueDay: 31, joinedOn: "2026-10-31" });
  due = await outstanding(tF.id);
  ok("T_F dueDay=31 clamps (Nov 30 bill only = 3100)", approx(due, 3100), `got ${due}`);

  // T_I: opening balance + join today on due day
  const tI = await mkTenant({ fullName: "Tenant India", fullAddress: "12 MG Road, Indore", phone: "9876510007", propertyId: p1.id, monthlyRent: 4000, rentDueDay: 26, joinedOn: "2026-12-26", openingDueAmount: 1500 });
  due = await outstanding(tI.id);
  ok("T_I due = 1500 (opening only; first rent bill Jan 26)", approx(due, 1500), `got ${due}`);

  // Hostel capacity: 2 beds → 2nd ok, 3rd rejected
  const tG = await mkTenant({ fullName: "Tenant Golf", fullAddress: "45 Station Rd, Indore", phone: "9876510008", propertyId: p2.id, monthlyRent: 8000, rentDueDay: 5, joinedOn: "2026-12-20" });
  ok("2nd hostel tenant accepted (2 beds)", Boolean(tG.id));
  const tH = await mkTenant({ fullName: "Tenant Hotel", fullAddress: "45 Station Rd, Indore", phone: "9876510009", propertyId: p2.id, monthlyRent: 8000, rentDueDay: 5, joinedOn: "2026-12-20" });
  ok("3rd hostel tenant rejected (capacity)", tH.res.status >= 400, `got ${tH.res.status}`);

  // Idempotency: repeated reads must not duplicate charges
  const n1 = (await ledgerEntries(tA.id)).length;
  await outstanding(tA.id);
  await outstanding(tA.id);
  const n2 = (await ledgerEntries(tA.id)).length;
  ok("repeated reads don't duplicate ledger charges", n1 === n2 && n1 > 0, `before ${n1} after ${n2}`);

  console.log("\n== Phase 4: payments (exact / over / partial / dueMonth / edit) ==");
  const pay = async (body) => api(HOST_A, "POST", "/collections/collect", { token: owner1.access, body });

  r = await pay({ tenantId: tA.id, amount: 18000, paidOn: "2026-12-26", mode: "UPI", utr: "UTR0001" });
  ok("exact payment accepted", r.status === 201 || r.status === 200, `got ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  due = await outstanding(tA.id);
  ok("T_A due = 0 after exact payment", approx(due, 0), `got ${due}`);

  r = await pay({ tenantId: tB.id, amount: 6000, paidOn: "2026-12-26", mode: "CASH" });
  due = await outstanding(tB.id);
  const cr = await credit(tB.id);
  ok("T_B overpay → due 0", approx(due, 0), `got ${due}`);
  ok(`T_B overpay → credit ≈ ${(6000 - expB).toFixed(2)}`, approx(cr, 6000 - expB), `got ${cr}`);

  r = await pay({ tenantId: tC.id, amount: 3000, paidOn: "2026-12-26", mode: "CARD" });
  due = await outstanding(tC.id);
  ok("T_C prepayment → due stays 0", approx(due, 0), `got ${due}`);
  const crC = await credit(tC.id);
  ok("T_C prepayment → credit 3000", approx(crC, 3000), `got ${crC}`);

  // dueMonth-directed payment + edit payment (ledger rebuild must not duplicate)
  r = await pay({ tenantId: tE.id, amount: 3000, paidOn: "2026-12-26", mode: "BANK_TRANSFER", dueMonth: "2026-10", notes: "October rent" });
  const payment = dig(r.body, "payment") ?? dig(r.body, "receipt")?.payment;
  const payId = payment?._id ?? payment?.id;
  ok("payment with dueMonth accepted", Boolean(payId), JSON.stringify(r.body).slice(0, 300));
  due = await outstanding(tE.id);
  ok("T_E due = 6000 after 3000 payment", approx(due, 6000), `got ${due}`);

  const nBefore = (await ledgerEntries(tE.id)).length;
  r = await api(HOST_A, "PATCH", `/collections/payments/${payId}`, { token: owner1.access, body: { amount: 6000 } });
  ok("edit payment 3000→6000 accepted", r.status === 200, `got ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  due = await outstanding(tE.id);
  ok("T_E due = 3000 after edit to 6000", approx(due, 3000), `got ${due}`);
  const nAfter = (await ledgerEntries(tE.id)).length;
  ok("edit payment does not duplicate ledger entries", nBefore === nAfter, `before ${nBefore} after ${nAfter}`);

  // listing payments by month
  r = await api(HOST_A, "GET", `/collections/payments?month=2026-12`, { token: owner1.access });
  const pays = dig(r.body, "payments");
  ok("list payments month=2026-12 returns 3 (T_E payment indexed under 2026-10)", Array.isArray(pays) && pays.length === 3, `got ${Array.isArray(pays) ? pays.length : JSON.stringify(r.body).slice(0, 150)}`);
  r = await api(HOST_A, "GET", `/collections/payments?month=2026-10`, { token: owner1.access });
  const paysOct = dig(r.body, "payments");
  ok("list payments month=2026-10 returns T_E dueMonth payment", Array.isArray(paysOct) && paysOct.length === 1, `got ${paysOct?.length}`);

  console.log("\n== Phase 5: vacate + settlement ==");
  // Settlement preview BEFORE vacating (hypothetical — must persist nothing)
  const entriesPre = (await ledgerEntries(tE.id)).length;
  r = await api(HOST_A, "POST", `/tenants/${tE.id}/settlement`, { token: owner1.access, body: { vacatedOn: "2026-12-20" } });
  const st = dig(r.body, "settlement");
  ok("settlement preview returns", r.status === 200 && st, JSON.stringify(r.body).slice(0, 300));
  if (st) {
    const expectRefund = st.depositHeld + st.creditBalance - st.outstandingRent - st.maintenanceCharges - st.damageCharges;
    ok("settlement refund math internally consistent", approx(st.refundAmount, Math.max(0, expectRefund)) , `refund ${st.refundAmount} vs ${expectRefund}`);
    ok("settlement netPayable consistent", approx(st.netPayableByTenant, Math.max(0, -expectRefund)), `net ${st.netPayableByTenant}`);
    ok("settlement deposit = 10000", st.depositHeld === 10000, `got ${st.depositHeld}`);
  }
  const entriesPost = (await ledgerEntries(tE.id)).length;
  ok("settlement preview persisted nothing", entriesPre === entriesPost, `before ${entriesPre} after ${entriesPost}`);

  // Vacate
  r = await api(HOST_A, "PATCH", `/tenants/${tE.id}/remove`, { token: owner1.access, body: { reason: "Relocating to Pune", vacatedOn: "2026-12-20" } });
  ok("vacate tenant accepted", r.status === 200, `got ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  r = await api(HOST_A, "GET", `/tenants/${tE.id}/outstanding`, { token: owner1.access });
  ok("vacated tenant outstanding still readable", r.status === 200, `got ${r.status}`);
  const dueVac = dig(r.body, "outstanding");
  // after vacate on Dec 20: 4 monthly (12000) + final prorated Dec 10→20 − 6000 paid
  ok("vacated tenant due ≈ 9000 + final proration(Dec10→20) − 6000 paid", dueVac >= 3800 && dueVac <= 4100, `got ${dueVac}`);
  r = await api(HOST_A, "GET", `/tenants?includeInactive=true`, { token: owner1.access });
  const allTenants = dig(r.body, "tenants");
  ok("includeInactive lists vacated tenant", Array.isArray(allTenants) && allTenants.some((t) => (t._id ?? t.id) === tE.id), `count ${allTenants?.length}`);

  console.log("\n== Phase 6: reports (PDF + XLSX) ==");
  r = await api(HOST_A, "POST", "/reports/generate", { token: owner1.access, body: { reportType: "dues", from: "2026-09-01", to: "2026-12-26", format: "pdf" } });
  const rep1 = dig(r.body, "report");
  ok("generate dues PDF report", r.status === 200 || r.status === 201, `got ${r.status} ${JSON.stringify(r.body).slice(0, 250)}`);
  if (rep1?._id ?? rep1?.id) {
    const dl = await apiRaw(HOST_A, `/reports/${rep1._id ?? rep1.id}/auth-download`, owner1.access);
    ok("PDF download non-empty + %PDF magic", dl.status === 200 && dl.buf.length > 500 && dl.buf.subarray(0, 4).toString() === "%PDF", `status ${dl.status} len ${dl.buf.length} head ${dl.buf.subarray(0, 4)}`);
  }
  r = await api(HOST_A, "POST", "/reports/generate", { token: owner1.access, body: { reportType: "collection", from: "2026-09-01", to: "2026-12-26", format: "xlsx" } });
  const rep2 = dig(r.body, "report");
  ok("generate collection XLSX report", r.status === 200 || r.status === 201, `got ${r.status}`);
  if (rep2?._id ?? rep2?.id) {
    const dl = await apiRaw(HOST_A, `/reports/${rep2._id ?? rep2.id}/auth-download`, owner1.access);
    ok("XLSX download non-empty + PK zip magic", dl.status === 200 && dl.buf.length > 500 && dl.buf.subarray(0, 2).toString() === "PK", `status ${dl.status} len ${dl.buf.length}`);
  }
  r = await api(HOST_A, "POST", "/reports/generate", { token: owner1.access, body: { reportType: "dues", from: "2026-12-26", to: "2026-09-01", format: "pdf" } });
  ok("report with from>to rejected 400", r.status === 400, `got ${r.status}`);

  console.log("\n== Phase 7: expenses ==");
  r = await api(HOST_A, "POST", "/expenses", { token: owner1.access, body: { propertyId: p1.id, category: "Cleaning", amount: 750, spentOn: "2026-12-05", paidBy: "Owner", paidTo: "CleanCo", notes: "Deep clean" } });
  ok("create expense Dec", r.status === 200 || r.status === 201, `got ${r.status} ${JSON.stringify(r.body).slice(0, 250)}`);
  r = await api(HOST_A, "POST", "/expenses", { token: owner1.access, body: { propertyId: p1.id, category: "Repair", amount: 1200, spentOn: "2026-11-10", paidBy: "Owner", paidTo: "FixIt" } });
  ok("create expense Nov", r.status === 200 || r.status === 201, `got ${r.status} ${JSON.stringify(r.body).slice(0, 250)}`);
  r = await api(HOST_A, "GET", `/expenses?month=2026-12&propertyId=${p1.id}`, { token: owner1.access });
  const exps = dig(r.body, "expenses");
  ok("expense month filter returns only Dec (1)", Array.isArray(exps) && exps.length === 1 && exps[0].amount === 750, `got ${JSON.stringify(exps)?.slice(0, 200)}`);

  console.log("\n== Phase 8: dashboard ==");
  r = await api(HOST_A, "GET", "/dashboard/summary", { token: owner1.access });
  const dash = dig(r.body, "summary") ?? dig(r.body, "dashboard") ?? r.body;
  ok("dashboard summary 200", r.status === 200, `got ${r.status}`);
  const collected = dash?.monthCollection;
  // monthCollection counts money RECEIVED in the month (cash-flow view), so it
  // includes the Dec-received payment that was FOR October.
  ok("dashboard monthCollection = 33000 (all payments received in Dec)", approx(collected, 33000), `got ${collected}`);
  ok("dashboard pendingDues = 4600 (T_F 3100 + T_I 1500)", approx(dash?.pendingDues, 4600), `got ${dash?.pendingDues}`);
  ok("dashboard totalCredit ≈ T_B + T_C credits", approx(dash?.totalCredit, 3000 + (6000 - expB)), `got ${dash?.totalCredit}`);
  ok("dashboard outstandingVacatedDues ≈ 3968", dash?.outstandingVacatedDues >= 3800 && dash?.outstandingVacatedDues <= 4100, `got ${dash?.outstandingVacatedDues}`);

  console.log("\n== Phase 9: caretaker journey ==");
  r = await api(HOST_A, "PATCH", `/properties/${p1.id}/caretaker`, { token: owner1.access, body: { caretaker: "Ramu Kaka", caretakerPhone: "9876520001" } });
  ok("assign caretaker", r.status === 200 || r.status === 201, `got ${r.status} ${JSON.stringify(r.body).slice(0, 250)}`);
  const onboarding = dig(r.body, "onboarding") ?? dig(r.body, "caretakerOnboarding");
  const tempPassword = onboarding?.tempPassword ?? dig(r.body, "tempPassword") ?? dig(r.body, "caretaker")?.tempPassword ?? dig(r.body, "credentials")?.tempPassword;
  if (tempPassword) {
    const lr = await api(HOST_B, "POST", "/auth/login", { body: { phone: "9876520001", password: tempPassword } });
    ok("caretaker can log in with temp password", lr.status === 200, `got ${lr.status} ${JSON.stringify(lr.body).slice(0, 200)}`);
    const ct = dig(lr.body, "accessToken") ?? dig(lr.body, "token") ?? dig(lr.body, "tokens")?.accessToken;
    if (ct) {
      const tl = await api(HOST_B, "GET", "/tenants", { token: ct });
      const list = dig(tl.body, "tenants");
      ok("caretaker sees only assigned property's tenants", Array.isArray(list) && list.every((t) => (t.propertyId?._id ?? t.propertyId) === p1.id), `count ${list?.length}`);
      const cp = await api(HOST_B, "POST", "/properties", { token: ct, body: { name: "Rogue", address: "Nowhere street 1" } });
      ok("caretaker cannot create property", cp.status === 403, `got ${cp.status}`);
    }
  } else {
    ok("caretaker temp password returned to owner (dev mode)", false, JSON.stringify(r.body).slice(0, 300));
  }

  console.log("\n== Phase 10: cross-owner isolation ==");
  r = await api(HOST_B, "POST", "/auth/register", { body: { name: "Owner Two", phone: "9876500003", password: "Passw0rd!456" } });
  const lr2 = await api(HOST_B, "POST", "/auth/login", { body: { phone: "9876500003", password: "Passw0rd!456" } });
  const owner2Access = dig(lr2.body, "accessToken") ?? dig(lr2.body, "token") ?? dig(lr2.body, "tokens")?.accessToken;
  ok("owner2 registered + logged in", Boolean(owner2Access), `reg ${r.status} login ${lr2.status}`);
  if (owner2Access) {
    r = await api(HOST_B, "GET", `/tenants/${tA.id}`, { token: owner2Access });
    ok("owner2 cannot read owner1 tenant", r.status === 403 || r.status === 404, `got ${r.status}`);
    r = await api(HOST_B, "GET", `/properties/${p1.id}`, { token: owner2Access });
    ok("owner2 cannot read owner1 property", r.status === 403 || r.status === 404, `got ${r.status}`);
    r = await api(HOST_B, "GET", "/tenants", { token: owner2Access });
    const l2 = dig(r.body, "tenants");
    ok("owner2 tenant list empty", Array.isArray(l2) && l2.length === 0, `got ${l2?.length}`);
    r = await api(HOST_B, "POST", "/collections/collect", { token: owner2Access, body: { tenantId: tA.id, amount: 100, paidOn: "2026-12-26", mode: "CASH" } });
    ok("owner2 cannot collect on owner1 tenant", r.status >= 400, `got ${r.status}`);
  }

  console.log("\n== Phase 11: token lifecycle ==");
  r = await api(HOST_B, "POST", "/auth/refresh", { body: { refreshToken: owner1.refresh } });
  const newAccess = dig(r.body, "accessToken") ?? dig(r.body, "token") ?? dig(r.body, "tokens")?.accessToken;
  ok("refresh issues new access token", r.status === 200 && Boolean(newAccess), `got ${r.status}`);
  if (newAccess) {
    r = await api(HOST_A, "GET", "/auth/me", { token: newAccess });
    ok("refreshed access token works", r.status === 200, `got ${r.status}`);
  }
  r = await api(HOST_B, "POST", "/auth/logout", { body: { refreshToken: owner1.refresh } });
  ok("logout accepted", r.status === 200, `got ${r.status}`);
  r = await api(HOST_B, "POST", "/auth/refresh", { body: { refreshToken: owner1.refresh } });
  ok("refresh after logout rejected", r.status === 401 || r.status === 403 || r.status === 400, `got ${r.status}`);

  console.log("\n== Phase 12: validation guardrails ==");
  r = await api(HOST_A, "POST", "/tenants", { token: owner1.access, body: { fullName: "Bad", fullAddress: "x", phone: "1", propertyId: p1.id, monthlyRent: -5, rentDueDay: 99, joinedOn: "not-a-date" } });
  ok("invalid tenant rejected 400", r.status === 400, `got ${r.status}`);
  r = await api(HOST_A, "POST", "/collections/collect", { token: owner1.access, body: { tenantId: tA.id, amount: 0, paidOn: "2026-12-26", mode: "CASH" } });
  ok("zero payment rejected 400", r.status === 400, `got ${r.status}`);
  r = await api(HOST_A, "GET", "/tenants", {});
  ok("unauthenticated request rejected 401", r.status === 401, `got ${r.status}`);

  console.log("\n== Phase 13: regression checks for review fixes ==");
  // B1: concurrent reads must not duplicate charges (unique index backstop)
  const cBefore = (await ledgerEntries(tF.id)).length;
  await Promise.all([outstanding(tF.id), outstanding(tF.id), outstanding(tF.id), outstanding(tF.id), outstanding(tF.id)]);
  const cAfter = (await ledgerEntries(tF.id)).length;
  ok("5 concurrent syncs create no duplicate charges", cBefore === cAfter, `before ${cBefore} after ${cAfter}`);

  // B3: editing rent rebuilds the ledger (no stale charges)
  r = await api(HOST_A, "PUT", `/tenants/${tF.id}`, { token: owner1.access, body: { monthlyRent: 6200 } });
  ok("edit tenant rent accepted", r.status === 200, `got ${r.status}`);
  due = await outstanding(tF.id);
  ok("rent revision keeps past bills at old rate (still 3100)", approx(due, 3100), `got ${due}`);

  // B3: moving joinedOn later removes stale charges
  r = await api(HOST_A, "PUT", `/tenants/${tD.id}`, { token: owner1.access, body: { joinedOn: "2026-12-20" } });
  due = await outstanding(tD.id);
  ok("joinedOn moved later → ledger rebuilt, due stays 0", approx(due, 0), `got ${due}`);

  // M2: vacating on a next_cycle property bills no final partial period
  r = await api(HOST_A, "PATCH", `/tenants/${tD.id}/remove`, { token: owner1.access, body: { reason: "Short stay over", vacatedOn: "2026-12-24" } });
  ok("vacate next_cycle tenant accepted", r.status === 200, `got ${r.status}`);
  due = await outstanding(tD.id);
  ok("next_cycle vacate → no final prorated charge, due 0", approx(due, 0), `got ${due}`);

  // allocations persisted on directed payments
  r = await api(HOST_A, "GET", `/collections/payments?month=2026-10`, { token: owner1.access });
  const octPay = dig(r.body, "payments")?.[0];
  ok("directed payment stores its allocation month", octPay?.allocations?.[0]?.month === "2026-10", JSON.stringify(octPay?.allocations ?? null));

  // m2: garbage refresh token → 401, not 500
  r = await api(HOST_B, "POST", "/auth/refresh", { body: { refreshToken: "garbage.token.value" } });
  ok("malformed refresh token → 4xx not 500", r.status >= 400 && r.status < 500, `got ${r.status}`);

  // double login same second → both succeed (jti uniqueness)
  const [l1, l2] = await Promise.all([
    api(HOST_B, "POST", "/auth/login", { body: { phone: "9876500003", password: "Passw0rd!456" } }),
    api(HOST_B, "POST", "/auth/login", { body: { phone: "9876500003", password: "Passw0rd!456" } }),
  ]);
  ok("two same-second logins both succeed", l1.status === 200 && l2.status === 200, `got ${l1.status}/${l2.status}`);

  console.log("\n== Phase 14: prepaid (advance) billing ==");
  const p4 = await mkProp({ name: "Prepaid PG", address: "9 College Rd, Indore", type: "hostels", prorationMode: "pro_rata_daily", billingMode: "prepaid", totalBeds: 5 });
  ok("create prepaid property", Boolean(p4.id));
  r = await api(HOST_A, "GET", `/properties/${p4.id}`, { token: owner1.access });
  ok("property returns billingMode=prepaid", dig(r.body, "property")?.billingMode === "prepaid", JSON.stringify(dig(r.body, "property")?.billingMode));

  // Mid-cycle join on a prepaid property: stub due IMMEDIATELY on joining
  const tP = await mkTenant({ fullName: "Tenant Prepaid", fullAddress: "9 College Rd, Indore", phone: "9876530001", propertyId: p4.id, monthlyRent: 3100, rentDueDay: 1, joinedOn: "2026-12-15" });
  ok("create prepaid tenant (inherits property mode)", Boolean(tP.id), JSON.stringify(tP.res.body).slice(0, 250));
  due = await outstanding(tP.id);
  ok("prepaid stub due on join day: Dec 15–31 = 17d @100 = 1700", approx(due, 1700), `got ${due}`);

  // Join ON the due day: full month due the same day (vs postpaid 0)
  const tQ = await mkTenant({ fullName: "Tenant Quick", fullAddress: "9 College Rd, Indore", phone: "9876530002", propertyId: p4.id, monthlyRent: 5000, rentDueDay: 1, joinedOn: "2026-12-01" });
  due = await outstanding(tQ.id);
  ok("prepaid join on due day → 5000 due immediately", approx(due, 5000), `got ${due}`);

  // Per-tenant override: prepaid tenant on a postpaid property
  const tR = await mkTenant({ fullName: "Tenant Override", fullAddress: "12 MG Road, Indore", phone: "9876530003", propertyId: p1.id, monthlyRent: 3100, rentDueDay: 26, joinedOn: "2026-12-20", billingMode: "prepaid" });
  due = await outstanding(tR.id);
  // stub Dec 20–25 = 6d @100 = 600, plus Dec 26 advance bill = 3100
  ok("tenant-level prepaid override on postpaid property → 600 + 3100 = 3700", approx(due, 3700), `got ${due}`);
  r = await api(HOST_A, "GET", `/tenants/${tR.id}`, { token: owner1.access });
  ok("tenant returns billingMode=prepaid", dig(r.body, "tenant")?.billingMode === "prepaid", JSON.stringify(dig(r.body, "tenant")?.billingMode));

  // Payment clears prepaid dues
  r = await pay({ tenantId: tQ.id, amount: 5000, paidOn: "2026-12-26", mode: "UPI" });
  due = await outstanding(tQ.id);
  ok("prepaid tenant paid in full → due 0", approx(due, 0), `got ${due}`);

  // Vacate during the stub period: ledger rebuilt to days actually stayed
  r = await api(HOST_A, "PATCH", `/tenants/${tP.id}/remove`, { token: owner1.access, body: { reason: "Changed city", vacatedOn: "2026-12-24" } });
  ok("vacate prepaid tenant accepted", r.status === 200, `got ${r.status}`);
  due = await outstanding(tP.id);
  ok("prepaid vacate in stub → only Dec 15–24 = 10d = 1000 owed", approx(due, 1000), `got ${due}`);

  console.log(`\n==== RESULT: ${passed} passed, ${failed} failed ====`);
  if (failures.length) {
    console.log("Failures:");
    for (const f of failures) console.log(`  - ${f}`);
  }
  process.exit(failed ? 1 : 0);
};

main().catch((e) => {
  console.error("journey crashed:", e);
  process.exit(2);
});
