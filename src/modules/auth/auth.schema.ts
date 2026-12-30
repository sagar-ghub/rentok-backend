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
  // Public registration can only create owner accounts. Caretakers are
  // created by their owner (assign-caretaker flow); admin is never public.
  // Self-registration is owner-only; caretaker accounts are created by owners.
  role: z.enum([UserRole.OWNER]).default(UserRole.OWNER),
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
  phone: phoneSchema,
  token: z.string().min(1, "Reset token is required"),
  newPassword: z.string().min(6, "Password must be at least 6 chars"),
});
