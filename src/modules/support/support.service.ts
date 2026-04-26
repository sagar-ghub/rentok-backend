import { logger } from "../../config/logger";
import { SupportTicketModel } from "./support.model";
import { CreateSupportTicketInput } from "./support.types";

class SupportService {
  async createTicket(payload: CreateSupportTicketInput, userId: string) {
    try {
      const ticket = await SupportTicketModel.create({
        ...payload,
        createdBy: userId,
      });
      logger.info("Support ticket created", { ticketId: ticket._id.toString(), userId });
      return ticket;
    } catch (error) {
      logger.error("Failed to create support ticket", { error, payload, userId });
      throw error;
    }
  }

  async listTickets(userId: string) {
    return SupportTicketModel.find({ createdBy: userId }).sort({ createdAt: -1 });
  }
}

export const supportService = new SupportService();
