# RentOk Backend API Reference (Frontend)

## Base URL
- Local: `http://localhost:5000/api/v1`
- API Prefix: `/api/v1`
- Health Check: `GET /health` (outside `/api/v1`)

## Auth / Headers
- Protected APIs require:
  - `Authorization: Bearer <access_token>`
- Default JSON header:
  - `Content-Type: application/json`
- Upload endpoint:
  - `Content-Type: multipart/form-data`

## Standard Success Response Shape
Most endpoints return:

```json
{
  "success": true,
  "message": "Human readable message",
  "...dataKeys": {}
}
```

Notes:
- The helper flattens object data at top level (not nested under `data`).
- Error shape generally:

```json
{
  "success": false,
  "message": "Error message"
}
```

---

## Enums Used By API

- `UserRole`: `admin | manager | staff`
- `TenantStatus`: `active | notice | vacated | inactive`
- `PaymentMode`: `UPI | CASH | BANK_TRANSFER | CARD`
- `ReminderChannel`: `sms | email | whatsapp | push`
- `MaintenancePriority`: `low | medium | high`
- `MaintenanceStatus`: `open | in_progress | resolved | closed`
- `ExpenseCategory`: `Electricity | Water | Salary | Repair | Internet | Other`
- `DocumentEntityType`: `tenant | property | maintenance | expense | support | report | other`
- `ReportType`: `dues | complaint | tenant | expense | lead | collection`
- `ReportFormat`: `xlsx | pdf`
- `NotificationType`: `rent_due | maintenance_update | system`
- `NotificationChannel`: `sms | email | push | whatsapp`
- `SupportTicketPriority`: `low | medium | high`

---

## Endpoint Summary

| Method | Endpoint | Protected |
|---|---|---|
| POST | `/auth/register` | No |
| POST | `/auth/login` | No |
| POST | `/auth/refresh` | No |
| POST | `/auth/logout` | No |
| POST | `/auth/forgot-password` | No |
| POST | `/auth/reset-password` | No |
| GET | `/dashboard/summary` | Yes |
| GET | `/properties` | Yes |
| POST | `/properties` | Yes |
| GET | `/properties/:id` | Yes |
| PUT | `/properties/:id` | Yes |
| DELETE | `/properties/:id` | Yes |
| GET | `/tenants` | Yes |
| POST | `/tenants` | Yes |
| GET | `/tenants/:tenantId` | Yes |
| PATCH | `/tenants/:tenantId/lease` | Yes |
| DELETE | `/tenants/:tenantId` | Yes |
| POST | `/collections/collect` | Yes |
| GET | `/collections/payments` | Yes |
| POST | `/collections/reminders` | Yes |
| GET | `/maintenance/requests` | Yes |
| POST | `/maintenance/requests` | Yes |
| PATCH | `/maintenance/requests/:requestId/status` | Yes |
| GET | `/expenses` | Yes |
| POST | `/expenses` | Yes |
| GET | `/finance/reports/pnl` | Yes |
| GET | `/documents` | Yes |
| POST | `/documents/upload` | Yes |
| POST | `/reports/generate` | Yes |
| GET | `/notifications` | Yes |
| POST | `/notifications/schedule` | Yes |
| POST | `/support/tickets` | Yes |
| GET | `/support/tickets` | Yes |

---

## Detailed Contracts

## 1) Auth

### POST `/auth/register`
- Auth: No
- Body:
```json
{
  "name": "string (min 2)",
  "phone": "string (8-20 chars)",
  "password": "string (min 6)",
  "role": "admin|manager|staff"
}
```
- Success `201`:
```json
{
  "success": true,
  "message": "User registered successfully",
  "token": "access_token",
  "refreshToken": "refresh_token",
  "user": { "id": "string", "name": "string", "role": "admin|manager|staff" }
}
```

### POST `/auth/login`
- Auth: No
- Body:
```json
{ "phone": "string", "password": "string" }
```
- Success `200`:
```json
{
  "success": true,
  "message": "Login successful",
  "token": "access_token",
  "refreshToken": "refresh_token",
  "user": { "id": "string", "name": "string", "role": "admin|manager|staff" }
}
```

### POST `/auth/refresh`
- Auth: No
- Body:
```json
{ "refreshToken": "string" }
```
- Success `200`:
```json
{ "success": true, "message": "Token refreshed", "token": "new_access_token" }
```

### POST `/auth/logout`
- Auth: No
- Body:
```json
{ "refreshToken": "string" }
```
- Success `200`:
```json
{ "success": true, "message": "Logged out successfully" }
```

### POST `/auth/forgot-password`
- Auth: No
- Body:
```json
{ "phone": "string" }
```
- Success `200`:
```json
{ "success": true, "message": "Password reset code sent", "resetToken": "string (OTP)" }
```

### POST `/auth/reset-password`
- Auth: No
- Body:
```json
{ "token": "string", "newPassword": "string" }
```
- Success `200`:
```json
{ "success": true, "message": "Password reset successful" }
```

## 2) Dashboard

### GET `/dashboard/summary`
- Auth: Yes
- Success `200`:
```json
{
  "success": true,
  "message": "Dashboard summary fetched",
  "totalProperties": 0,
  "occupiedBeds": 0,
  "totalBeds": 0,
  "activeTenants": 0,
  "pendingDues": 0,
  "monthCollection": 0,
  "openMaintenance": 0,
  "monthExpenses": 0
}
```

## 3) Properties

### GET `/properties`
- Auth: Yes
- Success: `{ success, message, properties: Property[] }`

### POST `/properties`
- Auth: Yes
- Body:
```json
{
  "name": "string",
  "address": "string",
  "totalBeds": 1,
  "occupiedBeds": 0,
  "caretaker": "string"
}
```
- Success: `{ success, message, property }`

### GET `/properties/:id`
- Auth: Yes
- Path Params: `id` (property id)
- Success: `{ success, message, property }`

### PUT `/properties/:id`
- Auth: Yes
- Path Params: `id`
- Body: partial of create body
- Success: `{ success, message, property }`

### DELETE `/properties/:id`
- Auth: Yes
- Path Params: `id`
- Success: `{ success, message }` (soft delete)

## 4) Tenants

### GET `/tenants`
- Auth: Yes
- Query Params:
  - `propertyId?: string`
  - `status?: active|notice|vacated|inactive`
- Success: `{ success, message, tenants: Tenant[] }`

### POST `/tenants`
- Auth: Yes
- Body:
```json
{
  "fullName": "string",
  "propertyId": "string",
  "roomNumber": "string",
  "monthlyRent": 0,
  "dueAmount": 0,
  "status": "active",
  "kycVerified": false,
  "leaseStart": "ISO date",
  "leaseEnd": "ISO date",
  "remarks": "string"
}
```
- Success: `{ success, message, tenant }`

### GET `/tenants/:tenantId`
- Auth: Yes
- Success: `{ success, message, tenant }`

### PATCH `/tenants/:tenantId/lease`
- Auth: Yes
- Body:
```json
{
  "leaseEnd": "ISO date",
  "monthlyRent": 0,
  "remarks": "string"
}
```
- Success: `{ success, message, tenant }`

### DELETE `/tenants/:tenantId`
- Auth: Yes
- Success: `{ success, message }` (soft delete)

## 5) Collections

### POST `/collections/collect`
- Auth: Yes
- Body:
```json
{
  "tenantId": "string",
  "amount": 0,
  "dueMonth": "YYYY-MM",
  "paidOn": "ISO date",
  "mode": "UPI|CASH|BANK_TRANSFER|CARD",
  "utr": "string"
}
```
- Success: `{ success, message, payment }`

### GET `/collections/payments?month=YYYY-MM`
- Auth: Yes
- Query Params:
  - `month` required (`YYYY-MM`)
- Success: `{ success, message, payments: Payment[] }`

### POST `/collections/reminders`
- Auth: Yes
- Body:
```json
{
  "tenantIds": ["tenantId1", "tenantId2"],
  "channel": "sms|email|whatsapp|push",
  "message": "string"
}
```
- Success: `{ success, message, reminder }`

## 6) Maintenance

### GET `/maintenance/requests`
- Auth: Yes
- Query Params:
  - `status?: open|in_progress|resolved|closed`
- Success: `{ success, message, requests }`

### POST `/maintenance/requests`
- Auth: Yes
- Body:
```json
{
  "propertyId": "string",
  "tenantId": "string",
  "roomNumber": "string",
  "title": "string",
  "description": "string",
  "priority": "low|medium|high",
  "estimatedCost": 0
}
```
- Success: `{ success, message, request }`

### PATCH `/maintenance/requests/:requestId/status`
- Auth: Yes
- Body:
```json
{
  "status": "open|in_progress|resolved|closed",
  "serviceProvider": "string",
  "actualCost": 0
}
```
- Success: `{ success, message, request }`

## 7) Expenses & Finance

### GET `/expenses?month=YYYY-MM`
- Auth: Yes
- Query Params:
  - `month` required (`YYYY-MM`)
- Success: `{ success, message, expenses }`

### POST `/expenses`
- Auth: Yes
- Body:
```json
{
  "propertyId": "string",
  "category": "Electricity|Water|Salary|Repair|Internet|Other",
  "amount": 0,
  "paidBy": "string",
  "paidTo": "string",
  "spentOn": "ISO date",
  "notes": "string"
}
```
- Success: `{ success, message, expense }`

### GET `/finance/reports/pnl?from=&to=`
- Auth: Yes
- Query Params:
  - `from` required (date parseable by JS Date)
  - `to` required (date parseable by JS Date)
- Success:
```json
{
  "success": true,
  "message": "PNL report generated",
  "totalCollection": 0,
  "totalExpense": 0,
  "net": 0
}
```

## 8) Documents

### GET `/documents?entityType=&entityId=`
- Auth: Yes
- Query Params:
  - `entityType` required (`tenant|property|maintenance|expense|support|report|other`)
  - `entityId` required
- Success: `{ success, message, documents }`

### POST `/documents/upload`
- Auth: Yes
- Content-Type: `multipart/form-data`
- Form fields:
  - `file` (required, max 10MB)
  - `entityType` required
  - `entityId` required
  - `tags` optional (array or comma-separated string)
- Success: `{ success, message, document }`

## 9) Reports

### POST `/reports/generate`
- Auth: Yes
- Body:
```json
{
  "reportType": "dues|complaint|tenant|expense|lead|collection",
  "from": "ISO date",
  "to": "ISO date",
  "format": "xlsx|pdf"
}
```
- Success:
```json
{
  "success": true,
  "message": "Report generated",
  "reportId": "string",
  "fileName": "string",
  "downloadUrl": "https://..."
}
```

## 10) Notifications

### GET `/notifications`
- Auth: Yes
- Success: `{ success, message, notifications }`

### POST `/notifications/schedule`
- Auth: Yes
- Body:
```json
{
  "type": "rent_due|maintenance_update|system",
  "tenantId": "string",
  "notifyOn": "ISO date",
  "channels": ["sms", "email"],
  "message": "string"
}
```
- Success: `{ success, message, notification }`

## 11) Support

### POST `/support/tickets`
- Auth: Yes
- Body:
```json
{
  "subject": "string",
  "description": "string",
  "priority": "low|medium|high"
}
```
- Success: `{ success, message, ticket }`

### GET `/support/tickets`
- Auth: Yes
- Success: `{ success, message, tickets }`

---

## Frontend Integration Notes
- Auth login/register return both `token` and `refreshToken`.
- Use `refreshToken` with `/auth/refresh` to get a new access token.
- All protected routes depend on access token validity.
- Date fields are accepted as parseable date strings and stored as dates.
- Query `month` format is strict: `YYYY-MM` where applicable.
- Soft delete is used for properties and tenants (records are not physically removed).
