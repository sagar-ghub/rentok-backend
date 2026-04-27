import { Request } from "express";

export enum UserRole {
  ADMIN = "admin",
  OWNER = "owner",
  CARETAKER = "caretaker",
}

export interface JwtPayload {
  userId: string;
  role: UserRole;
}

export interface AuthRequest extends Request {
  user?: JwtPayload;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  error?: string;
}
