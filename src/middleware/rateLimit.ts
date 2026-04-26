import { NextFunction, Request, Response } from "express";
import { sendError } from "../utils/response";

interface RateEntry {
  count: number;
  resetAt: number;
}

const attempts = new Map<string, RateEntry>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

export const authLimiter = (req: Request, res: Response, next: NextFunction): void => {
  const key = req.ip ?? "unknown";
  const now = Date.now();
  const existing = attempts.get(key);

  if (!existing || existing.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    next();
    return;
  }

  if (existing.count >= MAX_ATTEMPTS) {
    sendError(res, "Too many auth attempts. Please try again later.", 429);
    return;
  }

  existing.count += 1;
  attempts.set(key, existing);
  next();
};
