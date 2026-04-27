import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { assertPropertyAccess, getScopedPropertyIds } from "../auth/accessScope";
import { PropertyModel } from "../properties/properties.model";
import { PropertyOccupancyStatus } from "../properties/properties.types";
import { TenantModel } from "./tenants.model";
import { CreateTenantInput, UpdateLeaseInput, TenantStatus } from "./tenants.types";

class TenantService {
  async list(
    filters: { propertyId?: string; status?: TenantStatus },
    userId: string,
    role: UserRole
  ) {
    try {
      const query: Record<string, unknown> = { active: true };

      const scopedPropertyIds = await getScopedPropertyIds(userId, role);
      if (role !== UserRole.ADMIN) {
        query.propertyId = { $in: scopedPropertyIds ?? [] };
      }

      if (filters.propertyId) {
        if (role !== UserRole.ADMIN && !(scopedPropertyIds ?? []).includes(filters.propertyId)) {
          throw new AppError("Forbidden for this property", 403);
        }
        query.propertyId = filters.propertyId;
      }
      if (filters.status) {
        query.status = filters.status;
      }
      return TenantModel.find(query).sort({ createdAt: -1 });
    } catch (error) {
      logger.error("Failed to list tenants", { error, filters });
      throw error;
    }
  }

  async create(payload: CreateTenantInput, userId: string, role: UserRole) {
    try {
      await assertPropertyAccess(payload.propertyId, userId, role);

      const property = await PropertyModel.findOne({
        _id: payload.propertyId,
        active: true,
      });
      if (!property) {
        throw new AppError("Property not found", 404);
      }

      const existingActiveTenant = await TenantModel.findOne({
        propertyId: payload.propertyId,
        active: true,
        status: TenantStatus.ACTIVE,
      });
      if (existingActiveTenant) {
        throw new AppError("Property is currently occupied. Remove existing tenant first.", 400);
      }

      const tenant = await TenantModel.create({
        ...payload,
        status: payload.status ?? TenantStatus.ACTIVE,
        advanceAmount: payload.advanceAmount ?? 0,
        dueAmount: payload.dueAmount ?? 0,
        kycVerified: payload.kycVerified ?? false,
        createdBy: userId,
      });

      if (tenant.status === TenantStatus.ACTIVE) {
        property.occupancyStatus = PropertyOccupancyStatus.OCCUPIED;
        property.currentTenantId = tenant._id as never;
        await property.save();
      }

      logger.info("Tenant created", { tenantId: tenant._id.toString(), userId });
      return tenant;
    } catch (error) {
      logger.error("Failed to create tenant", { error, payload, userId });
      throw error;
    }
  }

  async getById(tenantId: string, userId: string, role: UserRole) {
    const tenant = await TenantModel.findOne({ _id: tenantId, active: true });
    if (!tenant) {
      throw new AppError("Tenant not found", 404);
    }
    await assertPropertyAccess(tenant.propertyId.toString(), userId, role);
    return tenant;
  }

  async updateLease(tenantId: string, payload: UpdateLeaseInput, userId: string, role: UserRole) {
    try {
      const existing = await this.getById(tenantId, userId, role);
      const tenant = await TenantModel.findOneAndUpdate(
        { _id: existing._id, active: true },
        { $set: payload },
        { new: true, runValidators: true }
      );

      if (!tenant) {
        throw new AppError("Tenant not found", 404);
      }
      logger.info("Tenant lease updated", { tenantId });
      return tenant;
    } catch (error) {
      logger.error("Failed to update tenant lease", { error, tenantId, payload });
      throw error;
    }
  }

  async softDelete(tenantId: string, userId: string, role: UserRole) {
    const tenant = await this.getById(tenantId, userId, role);

    tenant.active = false;
    tenant.status = TenantStatus.INACTIVE;
    await tenant.save();

    const property = await PropertyModel.findById(tenant.propertyId);
    if (property) {
      property.occupancyStatus = PropertyOccupancyStatus.AVAILABLE;
      property.currentTenantId = undefined;
      await property.save();
    }

    logger.info("Tenant soft deleted", { tenantId });
  }
}

export const tenantService = new TenantService();
