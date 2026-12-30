import { NextFunction, Request, Response } from "express";
import { sendError } from "../utils/response";

interface RateEntry {
  count: number;
  resetAt: number;
}

const attempts = new Map<string, RateEntry>();
const WINDOW_MS = 15 * 60 * 1000;
// Relaxed outside production so local testing/seeding isn't throttled.
const MAX_ATTEMPTS = process.env.NODE_ENV === "production" ? 10 : 100;

// Purge expired windows periodically — without this the Map grows forever
// (one entry per client IP seen since boot).
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of attempts) {
    if (entry.resetAt < now) {
      attempts.delete(key);
    }
  }
}, WINDOW_MS).unref();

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
