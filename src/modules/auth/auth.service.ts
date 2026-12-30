import bcrypt from "bcryptjs";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { env } from "../../config/env";
import { normalizePhone } from "../../utils/phone";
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
    // jti makes every refresh token unique — without it two logins within the
    // same second produce byte-identical JWTs (same payload, same iat), which
    // violates the unique index on RefreshToken.token and 500s the login.
    return jwt.sign(
      { userId, role, jti: crypto.randomUUID() },
      env.JWT_REFRESH_SECRET,
      {
        expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions["expiresIn"],
      }
    );
  }

  private getRefreshExpiryDate(): Date {
    // Keep the DB-side expiry in sync with the JWT's own expiry
    // (JWT_REFRESH_EXPIRES_IN, e.g. "7d", "12h", "30m").
    const match = /^(\d+)([smhd])$/.exec(env.JWT_REFRESH_EXPIRES_IN.trim());
    const unitMs: Record<string, number> = {
      s: 1000,
      m: 60 * 1000,
      h: 60 * 60 * 1000,
      d: 24 * 60 * 60 * 1000,
    };
    const ms = match
      ? Number(match[1]) * unitMs[match[2]]
      : 7 * 24 * 60 * 60 * 1000;
    return new Date(Date.now() + ms);
  }

  private toAuthResponse(
    token: string,
    refreshToken: string,
    user: { _id: string; name: string; phone?: string; role: UserRole }
  ): AuthPayload {
    return {
      token,
      refreshToken,
      user: {
        id: user._id.toString(),
        name: user.name,
        phone: user.phone,
        role: user.role,
      },
    };
  }

  async register(payload: RegisterInput): Promise<AuthPayload> {
    try {
      // Public registration can NEVER grant admin (admin bypasses all
      // property scoping). Caretakers are created by their owner through the
      // assign-caretaker flow, not self-registration.
      const requestedRole = this.normalizeStoredRole(String(payload.role ?? UserRole.OWNER));
      const role_ = requestedRole === UserRole.ADMIN ? UserRole.OWNER : requestedRole;

      const phone = normalizePhone(payload.phone);
      const existing = await UserModel.findOne({ phone });
      if (existing) {
        throw new AppError("Phone already registered", 409);
      }

      const hashedPassword = await bcrypt.hash(payload.password, 10);
      const user = await UserModel.create({
        name: payload.name,
        phone,
        role: role_,
        // ownerId is only meaningful when the owner links the caretaker; a
        // self-registered caretaker cannot attach itself to an owner.
        ownerId: undefined,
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
        phone: user.phone,
        role,
      });
    } catch (error) {
      logger.error("Failed to register user", { error, payload: redactAuthPayload(payload) });
      throw error;
    }
  }

  async login(payload: LoginInput): Promise<AuthPayload> {
    try {
      const phone = normalizePhone(payload.phone);
      const user = await UserModel.findOne({
        $or: [{ phone }, { phone: payload.phone.trim() }],
        active: true,
      });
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
        phone: user.phone,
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

      jwt.verify(refreshToken, env.JWT_REFRESH_SECRET);

      // Re-read the user so a deactivated or demoted account cannot keep
      // minting access tokens with its old role for the refresh window.
      const user = await UserModel.findOne({ _id: tokenDoc.userId, active: true });
      if (!user) {
        throw new AppError("User not found or inactive", 401);
      }
      const role = this.normalizeStoredRole(user.role);
      const token = this.createAccessToken(user._id.toString(), role);

      logger.info("Access token refreshed", { userId: tokenDoc.userId.toString() });
      return { token };
    } catch (error) {
      logger.error("Failed to refresh token", { error });
      throw error;
    }
  }

  async logout(refreshToken: string): Promise<void> {
    try {
      // Idempotent: logging out an already-revoked/unknown token succeeds —
      // a 404 here only leaks token validity to a caller.
      const updated = await RefreshTokenModel.findOneAndUpdate(
        { token: refreshToken, isRevoked: false },
        { isRevoked: true }
      );
      if (updated) {
        logger.info("Refresh token revoked", { tokenId: updated._id.toString() });
      }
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
      // Store phones in one canonical (E.164) form — a raw-format write here
      // would make the normalized login lookup miss this account.
      const normalizedPhone = normalizePhone(payload.phone.trim());
      const existingPhone = await UserModel.findOne({
        $or: [{ phone: normalizedPhone }, { phone: payload.phone.trim() }],
        _id: { $ne: userId },
      }).select("_id");
      if (existingPhone) {
        throw new AppError("Phone already registered", 409);
      }

      const user = await UserModel.findOneAndUpdate(
        { _id: userId, active: true },
        { $set: { name: payload.name.trim(), phone: normalizedPhone } },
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

  /**
   * Issues a random single-use OTP. The OTP must reach the user over SMS —
   * it is only returned in the API response outside production so the dev
   * flow keeps working until an SMS provider is wired in.
   */
  async requestPasswordReset(phone: string): Promise<string | undefined> {
    try {
      const normalized = normalizePhone(phone);
      const user = await UserModel.findOne({
        $or: [{ phone: normalized }, { phone: phone.trim() }],
        active: true,
      });
      if (!user) {
        throw new AppError("User with this phone number not found", 404);
      }

      // Invalidate any existing tokens for this user
      await PasswordResetModel.updateMany(
        { userId: user._id, isUsed: false },
        { isUsed: true }
      );

      // Cryptographically random 6-digit OTP
      const resetToken = String(crypto.randomInt(100000, 1000000));
      const resetExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

      await PasswordResetModel.create({
        userId: user._id,
        token: resetToken,
        expiresAt: resetExpires,
      });

      // TODO: send the OTP via SMS provider. Never return it in production.
      logger.info("Password reset requested", { userId: user._id.toString() });

      return env.NODE_ENV === "production" ? undefined : resetToken;
    } catch (error) {
      logger.error("Failed to request password reset", { error });
      throw error;
    }
  }

  async resetPassword(phone: string, token: string, newPassword: string): Promise<void> {
    try {
      // Scope the token to the account being reset — a bare token lookup
      // would let one user's OTP reset a different account.
      const normalized = normalizePhone(phone);
      const user = await UserModel.findOne({
        $or: [{ phone: normalized }, { phone: phone.trim() }],
        active: true,
      });
      if (!user) {
        throw new AppError("Invalid or expired reset token", 400);
      }

      const resetDoc = await PasswordResetModel.findOne({
        userId: user._id,
        token,
        expiresAt: { $gt: new Date() },
        isUsed: false,
      });

      if (!resetDoc) {
        throw new AppError("Invalid or expired reset token", 400);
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
