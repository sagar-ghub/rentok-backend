import bcrypt from "bcryptjs";
import crypto from "crypto";
import mongoose from "mongoose";
import { logger } from "../../config/logger";
import { normalizePhone } from "../../utils/phone";
import { env } from "../../config/env";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { scopedPropertyQuery } from "../auth/accessScope";
import { UserModel } from "../auth/auth.model";
import { TenantModel } from "../tenants/tenants.model";
import { TenantStatus } from "../tenants/tenants.types";
import { PropertyModel } from "./properties.model";
import { CreatePropertyInput, PropertyType, UpdatePropertyInput } from "./properties.types";

class PropertyService {
  /** The app sends `caretakerName`; the model stores `caretaker`. */
  private mapCaretakerName<T extends { caretaker?: string; caretakerName?: string }>(
    payload: T
  ): T {
    const mapped = { ...payload };
    if (!mapped.caretaker && mapped.caretakerName) {
      mapped.caretaker = mapped.caretakerName;
    }
    delete mapped.caretakerName;
    return mapped;
  }

  private async applyOccupiedBeds<T extends { _id: unknown }>(properties: T[]): Promise<T[]> {
    if (!properties.length) {
      return properties;
    }

    const ids = properties.map((property) => property._id);
    const counts = await TenantModel.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      {
        $match: {
          propertyId: { $in: ids },
          active: true,
          status: TenantStatus.ACTIVE,
        },
      },
      { $group: { _id: "$propertyId", count: { $sum: 1 } } },
    ]);

    const occupiedByProperty = new Map<string, number>(
      counts.map((item) => [String(item._id), item.count])
    );

    for (const property of properties) {
      (property as Record<string, unknown>).occupiedBeds =
        occupiedByProperty.get(String(property._id)) ?? 0;
    }

    return properties;
  }

  async listAll(userId: string, role: UserRole) {
    const scopeQuery = await scopedPropertyQuery(userId, role);
    const properties = await PropertyModel.find({ active: true, ...scopeQuery }).sort({
      createdAt: -1,
    });
    return this.applyOccupiedBeds(properties);
  }

  async create(payload: CreatePropertyInput, userId: string, role: UserRole) {
    try {
      if (role === UserRole.CARETAKER) {
        throw new AppError("Caretaker cannot create properties", 403);
      }

      const property = await PropertyModel.create({
        ...this.mapCaretakerName(payload as CreatePropertyInput & { caretakerName?: string }),
        type: payload.type ?? PropertyType.HOSTELS,
        totalBeds: payload.totalBeds ?? 0,
        occupiedBeds: 0,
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
    // scopeQuery itself contains an _id filter ({_id: {$in: [...]}}), so it
    // must be AND-ed with the requested id — spreading it after _id used to
    // OVERWRITE the id and return the caller's first property instead.
    const property = await PropertyModel.findOne({
      $and: [{ _id: propertyId }, { active: true }, scopeQuery],
    });
    if (!property) {
      throw new AppError("Property not found", 404);
    }
    await this.applyOccupiedBeds([property]);
    return property;
  }

  async update(propertyId: string, payload: UpdatePropertyInput, userId: string, role: UserRole) {
    try {
      if (role === UserRole.CARETAKER) {
        throw new AppError("Caretaker cannot update properties", 403);
      }

      const updateQuery =
        role === UserRole.ADMIN ? { _id: propertyId } : { _id: propertyId, createdBy: userId };
      const updated = await PropertyModel.findOneAndUpdate(
        updateQuery,
        {
          $set: this.mapCaretakerName(
            payload as UpdatePropertyInput & { caretakerName?: string }
          ),
        },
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
    const activeTenant = await TenantModel.findOne({
      propertyId,
      active: true,
      status: TenantStatus.ACTIVE,
    }).select("_id");
    if (activeTenant) {
      throw new AppError("Cannot delete occupied property. Remove tenant first.", 400);
    }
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

  async assignCaretaker(
    propertyId: string,
    payload: { caretaker?: string; caretakerPhone: string; ownerId?: string },
    userId: string,
    role: UserRole
  ) {
    if (role === UserRole.CARETAKER) {
      throw new AppError("Caretaker cannot assign caretaker details", 403);
    }

    const query = role === UserRole.ADMIN ? { _id: propertyId } : { _id: propertyId, createdBy: userId };
    const property = await PropertyModel.findOne(query);
    if (!property) {
      throw new AppError("Property not found", 404);
    }

    const ownerId = role === UserRole.ADMIN ? payload.ownerId ?? String(property.createdBy) : userId;
    // Same E.164 normalization as login/register — a caretaker stored with a
    // raw 10-digit phone could never log in from the app (it sends +91...).
    const normalizedPhone = normalizePhone(payload.caretakerPhone);
    let caretakerUser = await UserModel.findOne({
      $or: [{ phone: normalizedPhone }, { phone: payload.caretakerPhone.trim() }],
      active: true,
    });
    let onboarding:
      | {
          accountCreated: boolean;
          phone: string;
          tempPassword?: string;
        }
      | undefined;

    if (caretakerUser) {
      if (caretakerUser.role !== UserRole.CARETAKER) {
        throw new AppError("Phone belongs to a non-caretaker user", 400);
      }
      if (caretakerUser.ownerId && String(caretakerUser.ownerId) !== ownerId) {
        throw new AppError("Caretaker belongs to another owner", 403);
      }
    } else {
      // Random per-account temp password — a shared static password means
      // every caretaker can log into every other caretaker's account.
      const tempPassword = crypto
        .randomBytes(9)
        .toString("base64url")
        .slice(0, 10);
      const hashedPassword = await bcrypt.hash(tempPassword, 10);
      caretakerUser = await UserModel.create({
        name: payload.caretaker?.trim() || `Caretaker ${normalizedPhone}`,
        phone: normalizedPhone,
        password: hashedPassword,
        role: UserRole.CARETAKER,
        ownerId: new mongoose.Types.ObjectId(ownerId),
        managedPropertyIds: [property._id],
      });
      logger.info("Caretaker account auto-created from phone", {
        caretakerUserId: caretakerUser._id.toString(),
        ownerId,
        propertyId,
      });
      onboarding = {
        accountCreated: true,
        phone: normalizedPhone,
        tempPassword,
      };
    }

    const mappedPropertyIds = new Set(
      (caretakerUser.managedPropertyIds ?? []).map((id) => String(id))
    );
    mappedPropertyIds.add(String(property._id));
    caretakerUser.managedPropertyIds = [...mappedPropertyIds].map(
      (id) => new mongoose.Types.ObjectId(id)
    );
    caretakerUser.ownerId = caretakerUser.ownerId ?? new mongoose.Types.ObjectId(ownerId);
    await caretakerUser.save();

    const propertyCaretakers = new Set((property.caretakerUserIds ?? []).map((id) => String(id)));
    propertyCaretakers.add(caretakerUser._id.toString());

    property.caretaker = payload.caretaker?.trim() || caretakerUser.name;
    property.caretakerPhone = normalizedPhone;
    property.caretakerUserIds = [...propertyCaretakers].map((id) => new mongoose.Types.ObjectId(id));
    await property.save();

    logger.info("Property caretaker assigned", {
      propertyId,
      caretakerPhone: payload.caretakerPhone,
      caretakerUserId: caretakerUser._id.toString(),
    });

    if (!onboarding) {
      onboarding = {
        accountCreated: false,
        phone: normalizedPhone,
      };
    }
    return { property, onboarding };
  }
}

export const propertyService = new PropertyService();
