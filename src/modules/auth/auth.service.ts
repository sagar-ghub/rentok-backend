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
import { AuthPayload, LoginInput, RegisterInput } from "./auth.types";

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
      logger.error("Failed to register user", { error, payload });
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
      logger.error("Failed to login user", { error, payload });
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
}

export const authService = new AuthService();
