import { logger } from "../../config/logger";
import { AppError } from "../../middleware/errorHandler";
import { MaintenanceModel } from "./maintenance.model";
import {
  CreateMaintenanceInput,
  MaintenanceStatus,
  UpdateMaintenanceStatusInput,
} from "./maintenance.types";

class MaintenanceService {
  async list(status?: MaintenanceStatus) {
    try {
      const query: Record<string, unknown> = {};
      if (status) {
        query.status = status;
      }
      return MaintenanceModel.find(query).sort({ createdAt: -1 });
    } catch (error) {
      logger.error("Failed to list maintenance requests", { error, status });
      throw error;
    }
  }

  async create(payload: CreateMaintenanceInput, userId: string) {
    try {
      const request = await MaintenanceModel.create({
        ...payload,
        createdBy: userId,
      });
      logger.info("Maintenance request created", { requestId: request._id.toString() });
      return request;
    } catch (error) {
      logger.error("Failed to create maintenance request", { error, payload });
      throw error;
    }
  }

  async updateStatus(requestId: string, payload: UpdateMaintenanceStatusInput) {
    try {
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
