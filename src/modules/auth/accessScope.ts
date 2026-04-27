import mongoose from "mongoose";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { PropertyModel } from "../properties/properties.model";
import { IUserDocument, UserModel } from "./auth.model";

export const getUserForAccess = async (userId: string): Promise<IUserDocument> => {
  const user = await UserModel.findById(userId);
  if (!user || !user.active) {
    throw new AppError("User not found or inactive", 401);
  }
  return user;
};

export const getScopedPropertyIds = async (
  userId: string,
  role: UserRole
): Promise<string[] | null> => {
  if (role === UserRole.ADMIN) {
    return null;
  }

  if (role === UserRole.OWNER) {
    const properties = await PropertyModel.find({
      active: true,
      createdBy: userId,
    }).select("_id");
    return properties.map((property) => property._id.toString());
  }

  const user = await getUserForAccess(userId);
  const linkedIds = (user.managedPropertyIds ?? []).map((id) => id.toString());
  const caretakerProperties = await PropertyModel.find({
    active: true,
    $or: [{ caretakerUserIds: user._id }, { _id: { $in: linkedIds } }],
  }).select("_id");
  return caretakerProperties.map((property) => property._id.toString());
};

export const assertPropertyAccess = async (
  propertyId: string,
  userId: string,
  role: UserRole
): Promise<void> => {
  if (role === UserRole.ADMIN) {
    return;
  }

  const scopedIds = await getScopedPropertyIds(userId, role);
  if (!scopedIds?.includes(propertyId)) {
    throw new AppError("Forbidden for this property", 403);
  }
};

export const scopedPropertyQuery = async (
  userId: string,
  role: UserRole
): Promise<Record<string, unknown>> => {
  if (role === UserRole.ADMIN) {
    return {};
  }

  const scopedIds = await getScopedPropertyIds(userId, role);
  const objectIds = (scopedIds ?? []).map((id) => new mongoose.Types.ObjectId(id));
  return {
    _id: { $in: objectIds },
  };
};
