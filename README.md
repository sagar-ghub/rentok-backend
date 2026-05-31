# RentOk Backend

RentOk Backend is an Express + TypeScript + MongoDB API for a hostel/PG and rental property management app. It powers owner/caretaker mobile workflows for property occupancy, tenant lifecycle, rent collection, maintenance, expenses, documents, reports, notifications, and support tickets.

## Tech Stack

- Node.js + Express 5
- TypeScript
- MongoDB + Mongoose
- JWT access and refresh tokens
- Zod request validation
- Winston logging
- Cloudinary for document/report uploads when configured
- BullMQ/ioredis dependencies for background-job style workflows

## Setup

### Prerequisites

- Node.js 20 LTS or newer
- npm
- MongoDB local service or MongoDB Atlas URI

### 1. Install dependencies

```powershell
npm install
```

### 2. Configure environment

Create `.env` from `.env.example`.

Required:

```env
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb://localhost:27017/rentok
JWT_SECRET=replace_with_at_least_16_char_secret
JWT_REFRESH_SECRET=replace_with_at_least_16_char_refresh_secret
```

Optional:

```env
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
REDIS_HOST=localhost
REDIS_PORT=6379
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
CARETAKER_TEMP_PASSWORD=ChangeMe123
```

Cloudinary is optional for local development. Without it, document upload will not be production-ready, and report generation uses the API download fallback where supported.

### 3. Start MongoDB

Use a local MongoDB service or a hosted MongoDB Atlas URI.

### 4. Run locally

```powershell
npm run dev
```

Health check:

```text
GET http://localhost:5000/health
```

API base URL:

```text
http://localhost:5000/api/v1
```

## Scripts

```powershell
npm run dev        # Start local dev server with nodemon + ts-node
npm run build      # Compile TypeScript to dist
npm run start      # Run compiled dist/server.js
npm run typecheck  # TypeScript check without emitting files
npm test           # Placeholder: tests are not configured yet
```

## Main Features

- Auth: register, login, refresh, logout, development password reset flow
- Role model: `admin`, `owner`, `caretaker`
- Property management: create, list, update, soft delete, occupancy status, caretaker assignment by phone
- Tenant lifecycle: create, list, update, lease update, remove from property with reason, history preservation
- Rent collection: collect payments, tenant-specific payment history, edit past payments, automatic due recalculation
- Dashboard: scoped summary for properties, tenants, dues, collections, maintenance, and expenses
- Maintenance: create requests, list by status, update status and costs
- Expenses and finance: expense tracking and P&L reporting
- Documents: entity-based document metadata and Cloudinary upload flow
- Reports: generate report records with Cloudinary upload or local API download fallback
- Notifications: list and schedule notifications
- Support: create and list support tickets

## API Documentation

- Frontend handoff: `FRONTEND_API_GUIDE.md`
- API reference: `API_REFERENCE.md`

Some legacy examples in `API_REFERENCE.md` still need cleanup to match the latest owner/caretaker property and tenant model. Treat `FRONTEND_API_GUIDE.md` and the Zod schemas in `src/modules/*/*.schema.ts` as the safer implementation reference until that cleanup is complete.

## Project Structure

```text
src/
  app.ts                 Express app and route mounting
  server.ts              Server bootstrap
  config/                env, db, logger
  middleware/            auth, validation, rate limiting, errors
  modules/               domain modules
  types/                 shared request/response/auth types
  utils/                 response helpers and async handler
```

Each API module follows this shape:

```text
<module>.routes.ts       Express routes only
<module>.controller.ts   Request/response handling
<module>.service.ts      Business logic and DB access
<module>.model.ts        Mongoose schemas/models
<module>.schema.ts       Zod validation
<module>.types.ts        Module TypeScript types
```

## Current Development Notes

- Password reset is currently a development flow. It should be connected to SMS/WhatsApp/email OTP before production.
- Tests are not configured yet. The highest-risk areas to cover first are auth, role scoping, tenant due calculation, payment edit recalculation, and property occupancy transitions.
- Redis-backed jobs are represented at the API/service level, but production queue processors still need to be finalized.
- Product and growth planning is tracked in the mobile repo at `docs/PRODUCT_TODOS_AND_ROADMAP.md`.
