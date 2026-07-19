import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import {
  IRefreshTokenDocument,
  RefreshTokenModel,
  UserModel,
} from "./auth.model";
import { PasswordResetModel } from "./passwordReset.model";
import {
  AuthPayload,
  ChangePasswordInput,
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
} from "./auth.types";

const redactAuthPayload = (payload: unknown): unknown => {
  if (!payload || typeof payload !== "object") {
    return payload;
  }

  return Object.entries(payload as Record<string, unknown>).reduce<Record<string, unknown>>(
    (redacted, [key, value]) => {
      redacted[key] = key.toLowerCase().includes("password") ? "[REDACTED]" : value;
      return redacted;
    },
    {}
  );
};

class AuthService {
  private normalizeStoredRole(role: string): UserRole {
    if (role === "manager") {
      return UserRole.OWNER;
    }
    if (role === "staff") {
      return UserRole.CARETAKER;
    }
    if (role === UserRole.ADMIN || role === UserRole.OWNER || role === UserRole.CARETAKER) {
      return role;
    }
    return UserRole.CARETAKER;
  }

  private createAccessToken(userId: string, role: UserRole): string {
    return jwt.sign({ userId, role }, env.JWT_SECRET, {
      expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
    });
  }

  private createRefreshToken(userId: string, role: UserRole): string {
    return jwt.sign({ userId, role }, env.JWT_REFRESH_SECRET, {
      expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions["expiresIn"],
    });
  }

  private getRefreshExpiryDate(): Date {
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    return new Date(now + sevenDaysMs);
  }

  private toAuthResponse(
    token: string,
    refreshToken: string,
    user: { _id: string; name: string; role: UserRole }
  ): AuthPayload {
    return {
      token,
      refreshToken,
      user: {
        id: user._id.toString(),
        name: user.name,
        role: user.role,
      },
    };
  }

  async register(payload: RegisterInput): Promise<AuthPayload> {
    try {
      const existing = await UserModel.findOne({ phone: payload.phone });
      if (existing) {
        throw new AppError("Phone already registered", 409);
      }

      const hashedPassword = await bcrypt.hash(payload.password, 10);
      const user = await UserModel.create({
        ...payload,
        ownerId: payload.role === UserRole.CARETAKER ? payload.ownerId : undefined,
        password: hashedPassword,
      });

      const role = this.normalizeStoredRole(user.role);
      const token = this.createAccessToken(user._id.toString(), role);
      const refreshToken = this.createRefreshToken(user._id.toString(), role);

      await RefreshTokenModel.create({
        userId: user._id,
        token: refreshToken,
        expiresAt: this.getRefreshExpiryDate(),
      });

      logger.info("User registered", { userId: user._id.toString(), phone: user.phone });
      return this.toAuthResponse(token, refreshToken, {
        _id: user._id.toString(),
        name: user.name,
        role,
      });
    } catch (error) {
      logger.error("Failed to register user", { error, payload: redactAuthPayload(payload) });
      throw error;
    }
  }

  async login(payload: LoginInput): Promise<AuthPayload> {
    try {
      const user = await UserModel.findOne({ phone: payload.phone, active: true });
      if (!user) {
        throw new AppError("Invalid credentials", 401);
      }

      const isPasswordValid = await bcrypt.compare(payload.password, user.password);
      if (!isPasswordValid) {
        throw new AppError("Invalid credentials", 401);
      }

      const role = this.normalizeStoredRole(user.role);
      const token = this.createAccessToken(user._id.toString(), role);
      const refreshToken = this.createRefreshToken(user._id.toString(), role);

      await RefreshTokenModel.create({
        userId: user._id,
        token: refreshToken,
        expiresAt: this.getRefreshExpiryDate(),
      });

      logger.info("User logged in", { userId: user._id.toString() });
      return this.toAuthResponse(token, refreshToken, {
        _id: user._id.toString(),
        name: user.name,
        role,
      });
    } catch (error) {
      logger.error("Failed to login user", { error, payload: redactAuthPayload(payload) });
      throw error;
    }
  }

  async refresh(refreshToken: string): Promise<{ token: string }> {
    try {
      const tokenDoc = (await RefreshTokenModel.findOne({
        token: refreshToken,
        isRevoked: false,
      })) as IRefreshTokenDocument | null;

      if (!tokenDoc) {
        throw new AppError("Invalid refresh token", 401);
      }
      if (tokenDoc.expiresAt.getTime() < Date.now()) {
        throw new AppError("Refresh token expired", 401);
      }

      const decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as jwt.JwtPayload;
      const role = this.normalizeStoredRole(String(decoded.role));
      const token = this.createAccessToken(
        (decoded.userId as string) ?? tokenDoc.userId.toString(),
        role
      );

      logger.info("Access token refreshed", { userId: tokenDoc.userId.toString() });
      return { token };
    } catch (error) {
      logger.error("Failed to refresh token", { error });
      throw error;
    }
  }

  async logout(refreshToken: string): Promise<void> {
    try {
      const updated = await RefreshTokenModel.findOneAndUpdate(
        { token: refreshToken, isRevoked: false },
        { isRevoked: true }
      );
      if (!updated) {
        throw new AppError("Refresh token not found", 404);
      }
      logger.info("Refresh token revoked", { tokenId: updated._id.toString() });
    } catch (error) {
      logger.error("Failed to logout", { error });
      throw error;
    }
  }

  async getProfile(userId: string) {
    try {
      const user = await UserModel.findOne({ _id: userId, active: true }).select("_id name phone role");
      if (!user) {
        throw new AppError("User not found", 404);
      }

      return {
        id: user._id.toString(),
        name: user.name,
        phone: user.phone,
        role: this.normalizeStoredRole(user.role),
      };
    } catch (error) {
      logger.error("Failed to fetch profile", { error, userId });
      throw error;
    }
  }

  async updateProfile(userId: string, payload: UpdateProfileInput) {
    try {
      const existingPhone = await UserModel.findOne({
        phone: payload.phone,
        _id: { $ne: userId },
      }).select("_id");
      if (existingPhone) {
        throw new AppError("Phone already registered", 409);
      }

      const user = await UserModel.findOneAndUpdate(
        { _id: userId, active: true },
        { $set: { name: payload.name.trim(), phone: payload.phone.trim() } },
        { new: true, runValidators: true }
      ).select("_id name phone role");

      if (!user) {
        throw new AppError("User not found", 404);
      }

      logger.info("Profile updated", { userId });
      return {
        id: user._id.toString(),
        name: user.name,
        phone: user.phone,
        role: this.normalizeStoredRole(user.role),
      };
    } catch (error) {
      logger.error("Failed to update profile", { error, userId, payload });
      throw error;
    }
  }

  async changePassword(userId: string, payload: ChangePasswordInput): Promise<void> {
    try {
      const user = await UserModel.findOne({ _id: userId, active: true });
      if (!user) {
        throw new AppError("User not found", 404);
      }

      const isCurrentPasswordValid = await bcrypt.compare(payload.currentPassword, user.password);
      if (!isCurrentPasswordValid) {
        throw new AppError("Current password is incorrect", 400);
      }

      user.password = await bcrypt.hash(payload.newPassword, 10);
      await user.save();

      logger.info("Password changed", { userId });
    } catch (error) {
      logger.error("Failed to change password", { error, userId });
      throw error;
    }
  }

  async requestPasswordReset(phone: string): Promise<string> {
    try {
      const user = await UserModel.findOne({ phone, active: true });
      if (!user) {
        throw new AppError("User with this phone number not found", 404);
      }

      // Invalidate any existing tokens for this user
      await PasswordResetModel.updateMany(
        { userId: user._id, isUsed: false },
        { isUsed: true }
      );

      // Hardcoded OTP for development as requested
      const resetToken = "1234";
      const resetExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

      await PasswordResetModel.create({
        userId: user._id,
        token: resetToken,
        expiresAt: resetExpires,
      });

      // In a real app, send SMS here. For now, log it.
      logger.info("Password reset requested", { phone });

      return resetToken;
    } catch (error) {
      logger.error("Failed to request password reset", { error, phone });
      throw error;
    }
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    try {
      const resetDoc = await PasswordResetModel.findOne({
        token,
        expiresAt: { $gt: new Date() },
        isUsed: false,
      });

      if (!resetDoc) {
        throw new AppError("Invalid or expired reset token", 400);
      }

      const user = await UserModel.findById(resetDoc.userId);
      if (!user || !user.active) {
        throw new AppError("User no longer active", 400);
      }

      user.password = await bcrypt.hash(newPassword, 10);
      await user.save();

      // Mark token as used
      resetDoc.isUsed = true;
      await resetDoc.save();

      // Revoke all existing refresh tokens for security
      await RefreshTokenModel.updateMany(
        { userId: user._id, isRevoked: false },
        { isRevoked: true }
      );

      logger.info("Password reset successful", { userId: user._id.toString() });
    } catch (error) {
      logger.error("Failed to reset password", { error });
      throw error;
    }
  }
}

export const authService = new AuthService();
