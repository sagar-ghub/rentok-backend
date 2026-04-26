import { Router } from "express";
import { authLimiter } from "../../middleware/rateLimit";
import { validate } from "../../middleware/validate";
import { login, logout, refresh, register } from "./auth.controller";
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
} from "./auth.schema";

export const authRouter = Router();

authRouter.post("/register", authLimiter, validate(registerSchema), register);
authRouter.post("/login", authLimiter, validate(loginSchema), login);
authRouter.post("/refresh", authLimiter, validate(refreshSchema), refresh);
authRouter.post("/logout", authLimiter, validate(logoutSchema), logout);
