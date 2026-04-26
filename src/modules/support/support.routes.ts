import { Router } from "express";
import { protect } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  createSupportTicket,
  listSupportTickets,
} from "./support.controller";
import { createSupportTicketSchema } from "./support.schema";

export const supportRouter = Router();

supportRouter.use(protect);
supportRouter.post("/tickets", validate(createSupportTicketSchema), createSupportTicket);
supportRouter.get("/tickets", listSupportTickets);
