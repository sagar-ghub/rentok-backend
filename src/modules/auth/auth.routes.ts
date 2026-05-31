import { Router } from "express";
import { protect } from "../../middleware/auth";
import { authLimiter } from "../../middleware/rateLimit";
import { validate } from "../../middleware/validate";
import { changePassword, login, logout, refresh, register, forgotPassword, resetPassword, getMe, updateMe } from "./auth.controller";
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  updateProfileSchema,
  changePasswordSchema,
} from "./auth.schema";

export const authRouter = Router();

authRouter.post("/register", authLimiter, validate(registerSchema), register);
authRouter.post("/login", authLimiter, validate(loginSchema), login);
authRouter.post("/refresh", authLimiter, validate(refreshSchema), refresh);
authRouter.post("/logout", authLimiter, validate(logoutSchema), logout);
authRouter.get("/me", protect, getMe);
authRouter.patch("/me", protect, validate(updateProfileSchema), updateMe);
authRouter.patch("/me/password", protect, validate(changePasswordSchema), changePassword);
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
