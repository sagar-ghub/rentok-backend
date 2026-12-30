import mongoose, { Document, Schema } from "mongoose";
import { UserRole } from "../../types";

export interface IUserDocument extends Document {
  name: string;
  phone: string;
  password: string;
  role: UserRole;
  ownerId?: mongoose.Types.ObjectId;
  managedPropertyIds: mongoose.Types.ObjectId[];
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUserDocument>(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true, trim: true },
    password: { type: String, required: true },
    role: {
      type: String,
      enum: Object.values(UserRole),
      default: UserRole.OWNER,
      required: true,
    },
    ownerId: { type: Schema.Types.ObjectId, ref: "User" },
    managedPropertyIds: [{ type: Schema.Types.ObjectId, ref: "Property" }],
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

userSchema.index({ phone: 1 }, { unique: true });
userSchema.index({ role: 1 });
userSchema.index({ ownerId: 1 });

export interface IRefreshTokenDocument extends Document {
  userId: mongoose.Types.ObjectId;
  token: string;
  expiresAt: Date;
  isRevoked: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const refreshTokenSchema = new Schema<IRefreshTokenDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    token: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    isRevoked: { type: Boolean, default: false },
  },
  { timestamps: true }
);

refreshTokenSchema.index({ token: 1 }, { unique: true });
refreshTokenSchema.index({ userId: 1 });
// TTL index: expired refresh tokens are deleted by MongoDB automatically
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const UserModel = mongoose.model<IUserDocument>("User", userSchema);
export const RefreshTokenModel = mongoose.model<IRefreshTokenDocument>(
  "RefreshToken",
  refreshTokenSchema
);
