import { UserRole } from "../../types";

export interface IUser {
  _id: string;
  name: string;
  phone: string;
  password: string;
  role: UserRole;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IRefreshToken {
  _id: string;
  userId: string;
  token: string;
  expiresAt: Date;
  isRevoked: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface RegisterInput {
  name: string;
  phone: string;
  password: string;
  role: UserRole;
  ownerId?: string;
}

export interface LoginInput {
  phone: string;
  password: string;
}

export interface UpdateProfileInput {
  name: string;
  phone: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface AuthPayload {
  token: string;
  refreshToken: string;
  user: {
    id: string;
    name: string;
    phone?: string;
    role: UserRole;
  };
}
