# RentOk Mobile API Guide

## Base
- Base URL: `https://rentok-backend.onrender.com/api/v1`
- Health: `GET /health`
- Auth header: `Authorization: Bearer <access_token>`
- Content type: `application/json` except document upload.

## Role Scope (mobile app)
- Mobile roles: `owner`, `caretaker`
- `owner`: own properties + related entities
- `caretaker`: only assigned properties/entities

## Auth
### `POST /auth/login`
- Body: `{ phone: string, password: string }`
- Response: `{ success, message, token, refreshToken, user: { id, name, role } }`

### `POST /auth/register`
- Body: `{ name, phone, password, role: "owner" | "caretaker", ownerId? }`
- Response: same envelope as login

### `POST /auth/refresh`
- Body: `{ refreshToken }`
- Response: `{ success, message, token }`

### `POST /auth/logout`
- Body: `{ refreshToken }`

## Properties
### `GET /properties`
- Protected
- Response: `{ success, message, properties: Property[] }`

### `POST /properties`
- Protected (`owner`/`admin`)
- Body: `{ name: string, address: string }`
- Response: `{ success, message, property }`

### `GET /properties/:id`
- Protected

### `PUT /properties/:id`
- Protected (`owner`/`admin`)
- Body (partial): `{ name?, address?, caretaker?, caretakerPhone?, occupancyStatus?, currentTenantId? }`

### `PATCH /properties/:id/caretaker`
- Protected (`owner`/`admin`)
- Best-practice flow: assign by phone
- Body: `{ caretakerPhone: string, caretaker?: string, ownerId?: string }`
- Notes:
  - Links existing caretaker by phone, or auto-creates caretaker account.
  - Automatically maps caretaker to property access.

### `DELETE /properties/:id`
- Soft delete property (`active=false`)

## Tenants
### `GET /tenants`
- Protected
- Query:
  - `propertyId?`
  - `status?` in `active|notice|vacated|inactive`
  - `includeInactive?` (`true|false`) to include removed/vacated tenants for history
- Response: `{ success, message, tenants: Tenant[] }`

### `POST /tenants`
- Protected
- Body:
  - `fullName`, `fullAddress`, `phone`, `propertyId`
  - `monthlyRent`, `rentDueDay` (1-31), `joinedOn`
  - optional: `securityDeposit`, `openingDueAmount`, `kycVerified`, `roomNumber`, `remarks`, `leaseStart`, `leaseEnd`
  - compatibility: legacy `advanceAmount` is still accepted as an alias for `securityDeposit`; new clients should send `securityDeposit`.
- Rules:
  - Only one active tenant per property.
  - Backdated joins auto-calculate dues from due-day cycle.
  - Security deposit is not rent credit and never reduces `dueAmount`.
  - Marks property as `occupied`.

### `GET /tenants/:tenantId`
- Protected

### `PATCH /tenants/:tenantId/lease`
- Protected
- Body: `{ leaseEnd?, monthlyRent?, remarks? }`

### `DELETE /tenants/:tenantId`
- Soft remove from property (history preserved)
- Sets tenant as vacated/inactive and property as available.

## Collections
### `POST /collections/collect`
- Protected
- Body:
  - `tenantId`, `amount`, `paidOn`, `mode`
  - optional: `dueMonth` (`YYYY-MM`), `utr`
- Response: `{ success, message, payment, receipt: { receiptNo, tenantName, amount, paidOn, balanceDue } }`

### `GET /collections/payments`
- Protected
- Query: `month?=YYYY-MM`
- Response: `{ success, message, payments: Payment[] }`

### `POST /collections/reminders`
- Protected
- Body: `{ tenantIds: string[], channel: "sms"|"email"|"whatsapp"|"push", message? }`

## Maintenance
### `GET /maintenance/requests`
- Protected
- Query: `status?` in `open|in_progress|resolved`

### `POST /maintenance/requests`
- Protected
- Body: `{ propertyId, tenantId?, roomNumber, title, description?, priority, estimatedCost? }`

### `PATCH /maintenance/requests/:requestId/status`
- Protected
- Body: `{ status, serviceProvider?, actualCost? }`

## Expenses
### `GET /expenses?month=YYYY-MM`
### `POST /expenses`

## Finance
### `GET /finance/reports/pnl?from=<ISO>&to=<ISO>`
- Response: `{ success, message, totalCollection, totalExpense, net }`

## Documents
### `GET /documents?entityType=&entityId=`
### `POST /documents/upload`
- `multipart/form-data`
- Fields: `file`, `entityType`, `entityId`, `tags[]`
- Cloudinary required for upload endpoints.

## Reports
### `POST /reports/generate`
- Body: `{ reportType, from, to, format }`
- `reportType`: `dues|complaint|tenant|expense|lead|collection`
- `format`: `xlsx|pdf`

## Notifications
### `GET /notifications`
### `POST /notifications/schedule`
- Body: `{ type, tenantId, notifyOn, channels }`

## Support
### `POST /support/tickets`
### `GET /support/tickets`

## Common Error Envelope
- `{ success: false, message: string, errors?: unknown }`
- Validation errors: HTTP `400`
- Unauthorized: HTTP `401`
- Forbidden: HTTP `403`
