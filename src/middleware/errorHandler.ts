import { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { env } from "../config/env";
import { logger } from "../config/logger";

const SENSITIVE_FIELD_NAMES = new Set([
  "authorization",
  "cookie",
  "currentPassword",
  "newPassword",
  "password",
  "refreshToken",
  "resetToken",
  "token",
  // PII — a rent app's error logs must not collect phone numbers,
  // addresses, or payment references
  "phone",
  "caretakerPhone",
  "fullAddress",
  "utr",
  "tempPassword",
]);

const redactSensitiveValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(redactSensitiveValue);
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  return Object.entries(value as Record<string, unknown>).reduce<Record<string, unknown>>(
    (redacted, [key, nestedValue]) => {
      redacted[key] = SENSITIVE_FIELD_NAMES.has(key) ? "[REDACTED]" : redactSensitiveValue(nestedValue);
      return redacted;
    },
    {}
  );
};

export class AppError extends Error {
  public statusCode: number;
  public isOperational: boolean;

  constructor(message: string, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export const notFound = (req: Request, _res: Response, next: NextFunction): void => {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
};

export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): Response => {
  const normalizedError = err as Error & { statusCode?: number; code?: number | string };

  logger.error("Request failed", {
    requestId: res.getHeader("x-request-id"),
    path: req.originalUrl,
    method: req.method,
    params: req.params,
    query: req.query,
    body: redactSensitiveValue(req.body),
    errorName: normalizedError.name,
    errorMessage: normalizedError.message,
    errorCode: normalizedError.code,
    stack: normalizedError.stack,
  });

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
  }

  // Expired/malformed JWTs are auth failures, not server errors.
  if (
    normalizedError.name === "JsonWebTokenError" ||
    normalizedError.name === "TokenExpiredError" ||
    normalizedError.name === "NotBeforeError"
  ) {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token",
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: err.issues,
    });
  }

  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({
      success: false,
      message: `Invalid ${err.path}: ${err.value}`,
    });
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return res.status(400).json({
      success: false,
      message: err.message,
    });
  }

  return res.status(500).json({
    success: false,
    message: env.NODE_ENV === "production" ? "Internal server error" : err.message,
  });
};
