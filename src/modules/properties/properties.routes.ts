import { Router } from "express";
import { protect, requireRoles } from "../../middleware/auth";
import { UserRole } from "../../types";
import { validate } from "../../middleware/validate";
import {
  assignPropertyCaretaker,
  createProperty,
  deleteProperty,
  getProperty,
  listProperties,
  updateProperty,
} from "./properties.controller";
import {
  assignCaretakerSchema,
  createPropertySchema,
  updatePropertySchema,
} from "./properties.schema";

export const propertyRouter = Router();

propertyRouter.use(protect);
propertyRouter.get("/", listProperties);
propertyRouter.post(
  "/",
  requireRoles(UserRole.ADMIN, UserRole.OWNER),
  validate(createPropertySchema),
  createProperty
);
propertyRouter.get("/:id", getProperty);
propertyRouter.put(
  "/:id",
  requireRoles(UserRole.ADMIN, UserRole.OWNER),
  validate(updatePropertySchema),
  updateProperty
);
propertyRouter.patch(
  "/:id/caretaker",
  requireRoles(UserRole.ADMIN, UserRole.OWNER),
  validate(assignCaretakerSchema),
  assignPropertyCaretaker
);
propertyRouter.delete("/:id", requireRoles(UserRole.ADMIN, UserRole.OWNER), deleteProperty);
