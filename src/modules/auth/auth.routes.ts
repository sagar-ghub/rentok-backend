import { Router } from "express";
import { authLimiter } from "../../middleware/rateLimit";
import { validate } from "../../middleware/validate";
import { login, logout, refresh, register, forgotPassword, resetPassword } from "./auth.controller";
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "./auth.schema";

export const authRouter = Router();

authRouter.post("/register", authLimiter, validate(registerSchema), register);
authRouter.post("/login", authLimiter, validate(loginSchema), login);
authRouter.post("/refresh", authLimiter, validate(refreshSchema), refresh);
authRouter.post("/logout", authLimiter, validate(logoutSchema), logout);
authRouter.post(
  "/forgot-password",
  authLimiter,
  validate(forgotPasswordSchema),
  forgotPassword
);
authRouter.post(
  "/reset-password",
  authLimiter,
  validate(resetPasswordSchema),
  resetPassword
);
