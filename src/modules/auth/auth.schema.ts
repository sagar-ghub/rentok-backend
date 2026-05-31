import { z } from "zod";
import { UserRole } from "../../types";

const phoneSchema = z
  .string()
  .trim()
  .min(8, "Phone must be at least 8 digits")
  .max(20, "Phone cannot exceed 20 digits");

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 chars"),
  phone: phoneSchema,
  password: z.string().min(6, "Password must be at least 6 chars"),
  role: z.nativeEnum(UserRole),
  ownerId: z.string().trim().optional(),
});

export const loginSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(1, "Password is required"),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, "refreshToken is required"),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(1, "refreshToken is required"),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 chars"),
  phone: phoneSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(6, "Password must be at least 6 chars"),
});

export const forgotPasswordSchema = z.object({
  phone: phoneSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Reset token is required"),
  newPassword: z.string().min(6, "Password must be at least 6 chars"),
});
