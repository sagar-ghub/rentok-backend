import { Router } from "express";
import { protect } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  createProperty,
  deleteProperty,
  getProperty,
  listProperties,
  updateProperty,
} from "./properties.controller";
import { createPropertySchema, updatePropertySchema } from "./properties.schema";

export const propertyRouter = Router();

propertyRouter.use(protect);
propertyRouter.get("/", listProperties);
propertyRouter.post("/", validate(createPropertySchema), createProperty);
propertyRouter.get("/:id", getProperty);
propertyRouter.put("/:id", validate(updatePropertySchema), updateProperty);
propertyRouter.delete("/:id", deleteProperty);
