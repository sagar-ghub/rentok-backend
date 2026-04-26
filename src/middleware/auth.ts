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
      role: decoded.role as UserRole,
    } as JwtPayload;
    next();
  } catch {
    next(new AppError("Invalid or expired token", 401));
  }
};
