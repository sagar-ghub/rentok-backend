import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { scopedPropertyQuery } from "../auth/accessScope";
import { PropertyModel } from "./properties.model";
import { CreatePropertyInput, UpdatePropertyInput } from "./properties.types";

class PropertyService {
  async listAll(userId: string, role: UserRole) {
    const scopeQuery = await scopedPropertyQuery(userId, role);
    return PropertyModel.find({ active: true, ...scopeQuery }).sort({ createdAt: -1 });
  }

  async create(payload: CreatePropertyInput, userId: string, role: UserRole) {
    try {
      if (role === UserRole.CARETAKER) {
        throw new AppError("Caretaker cannot create properties", 403);
      }

      if (
        payload.occupiedBeds !== undefined &&
        payload.occupiedBeds > payload.totalBeds
      ) {
        throw new AppError("occupiedBeds cannot exceed totalBeds", 400);
      }

      const property = await PropertyModel.create({
        ...payload,
        occupiedBeds: payload.occupiedBeds ?? 0,
        caretakerUserIds: payload.caretakerUserIds ?? [],
        createdBy: userId,
      });

      logger.info("Property created", { propertyId: property._id.toString(), userId });
      return property;
    } catch (error) {
      logger.error("Failed to create property", { error, payload, userId });
      throw error;
    }
  }

  async getById(propertyId: string, userId: string, role: UserRole) {
    const scopeQuery = await scopedPropertyQuery(userId, role);
    const property = await PropertyModel.findOne({
      _id: propertyId,
      active: true,
      ...scopeQuery,
    });
    if (!property) {
      throw new AppError("Property not found", 404);
    }
    return property;
  }

  async update(propertyId: string, payload: UpdatePropertyInput, userId: string, role: UserRole) {
    try {
      if (role === UserRole.CARETAKER) {
        throw new AppError("Caretaker cannot update properties", 403);
      }

      const current = await this.getById(propertyId, userId, role);
      const totalBeds = payload.totalBeds ?? current.totalBeds;
      const occupiedBeds = payload.occupiedBeds ?? current.occupiedBeds;
      if (occupiedBeds > totalBeds) {
        throw new AppError("occupiedBeds cannot exceed totalBeds", 400);
      }

      const updateQuery =
        role === UserRole.ADMIN ? { _id: propertyId } : { _id: propertyId, createdBy: userId };
      const updated = await PropertyModel.findOneAndUpdate(
        updateQuery,
        { $set: payload },
        { new: true, runValidators: true }
      );

      if (!updated) {
        throw new AppError("Property not found", 404);
      }

      logger.info("Property updated", { propertyId });
      return updated;
    } catch (error) {
      logger.error("Failed to update property", { error, propertyId, payload });
      throw error;
    }
  }

  async softDelete(propertyId: string, userId: string, role: UserRole) {
    if (role === UserRole.CARETAKER) {
      throw new AppError("Caretaker cannot delete properties", 403);
    }

    const query =
      role === UserRole.ADMIN ? { _id: propertyId } : { _id: propertyId, createdBy: userId };
    const updated = await PropertyModel.findOneAndUpdate(
      query,
      { $set: { active: false } },
      { new: true }
    );
    if (!updated) {
      throw new AppError("Property not found", 404);
    }
    logger.info("Property soft deleted", { propertyId });
    return updated;
  }
}

export const propertyService = new PropertyService();
