import { randomUUID } from "crypto";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import morgan from "morgan";
import { logger } from "./config/logger";
import { errorHandler, notFound } from "./middleware/errorHandler";
import { authRouter } from "./modules/auth/auth.routes";
import { propertyRouter } from "./modules/properties/properties.routes";
import { tenantRouter } from "./modules/tenants/tenants.routes";
import { collectionRouter } from "./modules/collections/collections.routes";
import { maintenanceRouter } from "./modules/maintenance/maintenance.routes";
import { expenseRouter } from "./modules/expenses/expenses.routes";
import { financeRouter } from "./modules/finance/finance.routes";
import { documentRouter } from "./modules/documents/documents.routes";
import { reportRouter } from "./modules/reports/reports.routes";
import { notificationRouter } from "./modules/notifications/notifications.routes";
import { supportRouter } from "./modules/support/support.routes";
import { dashboardRouter } from "./modules/dashboard/dashboard.routes";

// Every API response gets both `_id` and `id` so clients can rely on `id`.
mongoose.set("toJSON", {
  virtuals: true,
  versionKey: false,
});

export const app = express();

// Behind a proxy/load balancer (Render, Heroku, nginx) req.ip would otherwise
// be the proxy's IP — the rate limiter would throttle ALL users as one.
app.set("trust proxy", 1);

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan("dev"));
app.use((req, res, next) => {
  const requestId = randomUUID();
  const startHrTime = process.hrtime.bigint();

  res.setHeader("x-request-id", requestId);

  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - startHrTime) / 1_000_000;
    logger.info("HTTP request completed", {
      requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Number(durationMs.toFixed(2)),
    });
  });

  next();
});

app.get("/health", (_req, res) => {
  res.status(200).json({ success: true, message: "RentOk API healthy" });
});

app.use("/api/v1/auth", authRouter);
app.use("/auth", authRouter);
app.use("/api/v1/properties", propertyRouter);
app.use("/properties", propertyRouter);
app.use("/api/v1/tenants", tenantRouter);
app.use("/tenants", tenantRouter);
app.use("/api/v1/collections", collectionRouter);
app.use("/collections", collectionRouter);
app.use("/api/v1/maintenance", maintenanceRouter);
app.use("/maintenance", maintenanceRouter);
app.use("/api/v1/expenses", expenseRouter);
app.use("/expenses", expenseRouter);
app.use("/api/v1/finance", financeRouter);
app.use("/finance", financeRouter);
app.use("/api/v1/documents", documentRouter);
app.use("/documents", documentRouter);
app.use("/api/v1/reports", reportRouter);
app.use("/reports", reportRouter);
app.use("/api/v1/notifications", notificationRouter);
app.use("/notifications", notificationRouter);
app.use("/api/v1/support", supportRouter);
app.use("/support", supportRouter);
app.use("/api/v1/dashboard", dashboardRouter);
app.use("/dashboard", dashboardRouter);

app.use(notFound);
app.use(errorHandler);
