import { Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { supportService } from "./support.service";

export const createSupportTicket = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const ticket = await supportService.createTicket(req.body, req.user!.userId);
    return sendSuccess(res, "Support ticket created", { ticket }, 201);
  }
);

export const listSupportTickets = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const tickets = await supportService.listTickets(req.user!.userId);
    return sendSuccess(res, "Support tickets fetched", { tickets });
  }
);
