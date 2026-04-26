import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { PropertyModel } from "./properties.model";
import { CreatePropertyInput, UpdatePropertyInput } from "./properties.types";

class PropertyService {
  async listAll() {
    return PropertyModel.find({ active: true }).sort({ createdAt: -1 });
  }

  async create(payload: CreatePropertyInput, userId: string) {
    try {
      if (
        payload.occupiedBeds !== undefined &&
        payload.occupiedBeds > payload.totalBeds
      ) {
        throw new AppError("occupiedBeds cannot exceed totalBeds", 400);
      }

      const property = await PropertyModel.create({
        ...payload,
        occupiedBeds: payload.occupiedBeds ?? 0,
        createdBy: userId,
      });

      logger.info("Property created", { propertyId: property._id.toString(), userId });
      return property;
    } catch (error) {
      logger.error("Failed to create property", { error, payload, userId });
      throw error;
    }
  }

  async getById(propertyId: string) {
    const property = await PropertyModel.findOne({ _id: propertyId, active: true });
    if (!property) {
      throw new AppError("Property not found", 404);
    }
    return property;
  }

  async update(propertyId: string, payload: UpdatePropertyInput) {
    try {
      const current = await this.getById(propertyId);
      const totalBeds = payload.totalBeds ?? current.totalBeds;
      const occupiedBeds = payload.occupiedBeds ?? current.occupiedBeds;
      if (occupiedBeds > totalBeds) {
        throw new AppError("occupiedBeds cannot exceed totalBeds", 400);
      }

      const updated = await PropertyModel.findByIdAndUpdate(
        propertyId,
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

  async softDelete(propertyId: string) {
    const updated = await PropertyModel.findByIdAndUpdate(
      propertyId,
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
