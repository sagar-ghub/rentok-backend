import { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { authService } from "./auth.service";

export const register = asyncHandler(async (req: Request, res: Response) => {
  const authData = await authService.register(req.body);
  return sendSuccess(res, "User registered successfully", authData, 201);
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const authData = await authService.login(req.body);
  return sendSuccess(res, "Login successful", {
    token: authData.token,
    user: authData.user,
    refreshToken: authData.refreshToken,
  });
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const tokenData = await authService.refresh(req.body.refreshToken);
  return sendSuccess(res, "Token refreshed", tokenData);
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  await authService.logout(req.body.refreshToken);
  return sendSuccess(res, "Logged out successfully");
});

export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const resetToken = await authService.requestPasswordReset(req.body.phone);
  return sendSuccess(res, "Password reset code sent", { resetToken });
});

export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  await authService.resetPassword(req.body.token, req.body.newPassword);
  return sendSuccess(res, "Password reset successful");
});
