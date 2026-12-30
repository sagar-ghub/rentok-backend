/**
 * Seeds the locally running dry-run API (scripts/dry-run-boot.ts, port 5050)
 * with a realistic demo dataset for UI preview.
 *
 * Demo login: phone 9999900001 / password Demo@12345
 */
const BASE = "http://127.0.0.1:5050/api/v1";

const api = async (method, path, { token, body } = {}) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (res.status >= 400) {
    console.error(`${method} ${path} -> ${res.status}`, JSON.stringify(json).slice(0, 200));
  }
  return json;
};

const dig = (b, k) => b?.[k] ?? b?.data?.[k];

const main = async () => {
  await api("POST", "/auth/register", {
    body: { name: "Demo Owner", phone: "9999900001", password: "Demo@12345" },
  });
  const login = await api("POST", "/auth/login", {
    body: { phone: "9999900001", password: "Demo@12345" },
  });
  const token = dig(login, "accessToken") ?? dig(login, "token");
  if (!token) throw new Error("login failed");

  const mkProp = async (p) => {
    const r = await api("POST", "/properties", { token, body: p });
    return dig(r, "property")?._id;
  };
  const flat = await mkProp({
    name: "Shanti Residency", address: "12 MG Road, Indore", type: "flat",
    flatSize: "2BHK", prorationMode: "pro_rata_daily", billingMode: "postpaid",
    graceDays: 5, totalBeds: 4, location: "Indore",
  });
  const pg = await mkProp({
    name: "Sunrise Boys PG", address: "45 Station Rd, Indore", type: "hostels",
    prorationMode: "pro_rata_daily", billingMode: "prepaid",
    totalBeds: 8, floors: 2, rooms: 6, location: "Indore",
  });
  const villa = await mkProp({
    name: "Lakeview Villa", address: "7 Lake View, Bhopal", type: "villa",
    prorationMode: "full_month", billingMode: "postpaid",
    amenities: "Garden, Parking", location: "Bhopal", totalBeds: 1,
  });

  const mkTenant = async (t) => {
    const r = await api("POST", "/tenants", { token, body: t });
    return dig(r, "tenant")?._id;
  };
  const t1 = await mkTenant({
    fullName: "Rahul Sharma", fullAddress: "12 MG Road, Indore", phone: "9888800001",
    propertyId: flat, roomNumber: "101", monthlyRent: 12000, rentDueDay: 5,
    joinedOn: "2026-08-05", securityDeposit: 24000,
  });
  const t2 = await mkTenant({
    fullName: "Priya Verma", fullAddress: "12 MG Road, Indore", phone: "9888800002",
    propertyId: flat, roomNumber: "102", monthlyRent: 11000, rentDueDay: 10,
    joinedOn: "2026-10-22", securityDeposit: 22000,
  });
  const t3 = await mkTenant({
    fullName: "Amit Patel", fullAddress: "45 Station Rd, Indore", phone: "9888800003",
    propertyId: pg, roomNumber: "B-2", monthlyRent: 6500, rentDueDay: 1,
    joinedOn: "2026-11-18", securityDeposit: 6500,
  });
  const t4 = await mkTenant({
    fullName: "Sneha Joshi", fullAddress: "45 Station Rd, Indore", phone: "9888800004",
    propertyId: pg, roomNumber: "B-3", monthlyRent: 7000, rentDueDay: 1,
    joinedOn: "2026-12-01", securityDeposit: 7000,
  });
  const t5 = await mkTenant({
    fullName: "Vikram Singh", fullAddress: "7 Lake View, Bhopal", phone: "9888800005",
    propertyId: villa, monthlyRent: 25000, rentDueDay: 1,
    joinedOn: "2026-09-01", securityDeposit: 50000, openingDueAmount: 5000,
  });

  const pay = (body) => api("POST", "/collections/collect", { token, body });
  await pay({ tenantId: t1, amount: 36000, paidOn: "2026-11-06", mode: "UPI", utr: "UTR881001" });
  await pay({ tenantId: t1, amount: 12000, paidOn: "2026-12-07", mode: "UPI", utr: "UTR881002" });
  await pay({ tenantId: t2, amount: 8000, paidOn: "2026-12-12", mode: "CASH", notes: "Partial — balance next week" });
  await pay({ tenantId: t3, amount: 10000, paidOn: "2026-12-02", mode: "BANK_TRANSFER", utr: "NEFT55001" });
  await pay({ tenantId: t4, amount: 7000, paidOn: "2026-12-01", mode: "UPI" });
  await pay({ tenantId: t5, amount: 75000, paidOn: "2026-12-03", mode: "BANK_TRANSFER", utr: "NEFT55002" });

  const exp = (body) => api("POST", "/expenses", { token, body });
  await exp({ propertyId: pg, category: "Cleaning", amount: 1800, spentOn: "2026-12-04", paidBy: "Owner", paidTo: "CleanKart", notes: "Monthly deep clean" });
  await exp({ propertyId: flat, category: "Repair", amount: 3200, spentOn: "2026-12-10", paidBy: "Caretaker", paidTo: "Sharma Hardware", notes: "Kitchen tap + geyser" });
  await exp({ propertyId: pg, category: "Electricity", amount: 5400, spentOn: "2026-12-15", paidBy: "Owner", paidTo: "MPEB" });
  await exp({ propertyId: villa, category: "Salary", amount: 8000, spentOn: "2026-12-01", paidBy: "Owner", paidTo: "Gardener" });

  await api("POST", "/maintenance/requests", { token, body: { propertyId: flat, tenantId: t2, roomNumber: "102", title: "Bathroom leakage", description: "Water seeping from flat 102 bathroom ceiling", priority: "high" } }).catch(() => {});
  await api("POST", "/maintenance/requests", { token, body: { propertyId: pg, roomNumber: "201", title: "WiFi router dead", description: "Second floor router not powering on", priority: "medium" } }).catch(() => {});

  await api("PATCH", `/properties/${flat}/caretaker`, { token, body: { caretaker: "Ramu Kaka", caretakerPhone: "9888800099" } });

  console.log("SEED DONE — login 9999900001 / Demo@12345");
};

main().catch((e) => {
  console.error("seed failed", e);
  process.exit(1);
});
