import { NextFunction, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { AppError } from "./errorHandler";
import { AuthRequest, JwtPayload, UserRole } from "../types";

const extractToken = (authorizationHeader?: string): string | null => {
  if (!authorizationHeader) {
    return null;
  }
  const [scheme, token] = authorizationHeader.split(" ");
  if (scheme !== "Bearer" || !token) {
    return null;
  }
  return token;
};

const normalizeRole = (value: unknown): UserRole => {
  if (value === "manager") {
    return UserRole.OWNER;
  }
  if (value === "staff") {
    return UserRole.CARETAKER;
  }
  if (value === UserRole.ADMIN || value === UserRole.OWNER || value === UserRole.CARETAKER) {
    return value;
  }
  throw new AppError("Invalid token role", 401);
};

export const protect = (req: AuthRequest, _res: Response, next: NextFunction): void => {
  const token = extractToken(req.headers.authorization);
  if (!token) {
    next(new AppError("Unauthorized", 401));
    return;
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
    req.user = {
      userId: decoded.userId as string,
      role: normalizeRole(decoded.role),
    } as JwtPayload;
    next();
  } catch {
    next(new AppError("Invalid or expired token", 401));
  }
};

export const requireRoles =
  (...allowedRoles: UserRole[]) =>
  (req: AuthRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError("Unauthorized", 401));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError("Forbidden", 403));
      return;
    }
    next();
  };
