import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { UserRole } from "../../types";
import { assertPropertyAccess, getScopedPropertyIds } from "../auth/accessScope";
import { MaintenanceModel } from "./maintenance.model";
import {
  CreateMaintenanceInput,
  MaintenanceStatus,
  UpdateMaintenanceStatusInput,
} from "./maintenance.types";

class MaintenanceService {
  private getMonthRange(month: string) {
    const [year, monthNumber] = month.split("-").map(Number);
    const from = new Date(Date.UTC(year ?? 1970, (monthNumber ?? 1) - 1, 1));
    const to = new Date(Date.UTC(year ?? 1970, monthNumber ?? 1, 1));
    return { from, to };
  }

  async list(status: MaintenanceStatus | undefined, month: string | undefined, userId: string, role: UserRole) {
    try {
      const query: Record<string, unknown> = {};
      if (status) {
        query.status = status;
      }
      if (month) {
        const range = this.getMonthRange(month);
        query.servicedOn = { $gte: range.from, $lt: range.to };
      }
      const scopedPropertyIds = await getScopedPropertyIds(userId, role);
      if (role !== UserRole.ADMIN) {
        query.propertyId = { $in: scopedPropertyIds ?? [] };
      }
      return MaintenanceModel.find(query).sort({ servicedOn: -1, createdAt: -1 });
    } catch (error) {
      logger.error("Failed to list maintenance requests", { error, status, month });
      throw error;
    }
  }

  async create(payload: CreateMaintenanceInput, userId: string, role: UserRole) {
    try {
      await assertPropertyAccess(payload.propertyId, userId, role);
      const request = await MaintenanceModel.create({
        ...payload,
        servicedOn: payload.servicedOn ?? new Date(),
        createdBy: userId,
      });
      logger.info("Maintenance request created", { requestId: request._id.toString() });
      return request;
    } catch (error) {
      logger.error("Failed to create maintenance request", { error, payload });
      throw error;
    }
  }

  async updateStatus(
    requestId: string,
    payload: UpdateMaintenanceStatusInput,
    userId: string,
    role: UserRole
  ) {
    try {
      const existing = await MaintenanceModel.findById(requestId);
      if (!existing) {
        throw new AppError("Maintenance request not found", 404);
      }
      await assertPropertyAccess(existing.propertyId.toString(), userId, role);

      const request = await MaintenanceModel.findByIdAndUpdate(
        requestId,
        { $set: payload },
        { new: true, runValidators: true }
      );
      if (!request) {
        throw new AppError("Maintenance request not found", 404);
      }
      logger.info("Maintenance request updated", { requestId, status: payload.status });
      return request;
    } catch (error) {
      logger.error("Failed to update maintenance request", {
        error,
        requestId,
        payload,
      });
      throw error;
    }
  }
}

export const maintenanceService = new MaintenanceService();
