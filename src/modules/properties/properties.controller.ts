import { Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { propertyService } from "./properties.service";

export const listProperties = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const properties = await propertyService.listAll(_req.user!.userId, _req.user!.role);
  return sendSuccess(res, "Properties fetched", { properties });
});

export const createProperty = asyncHandler(async (req: AuthRequest, res: Response) => {
  const property = await propertyService.create(req.body, req.user!.userId, req.user!.role);
  return sendSuccess(res, "Property created", { property }, 201);
});

export const getProperty = asyncHandler(async (req: AuthRequest, res: Response) => {
  const property = await propertyService.getById(
    String(req.params.id),
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Property fetched", { property });
});

export const updateProperty = asyncHandler(async (req: AuthRequest, res: Response) => {
  const property = await propertyService.update(
    String(req.params.id),
    req.body,
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Property updated", { property });
});

export const assignPropertyCaretaker = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const property = await propertyService.assignCaretaker(
      String(req.params.id),
      req.body,
      req.user!.userId,
      req.user!.role
    );
    return sendSuccess(res, "Property caretaker updated", { property });
  }
);

export const deleteProperty = asyncHandler(async (req: AuthRequest, res: Response) => {
  await propertyService.softDelete(String(req.params.id), req.user!.userId, req.user!.role);
  return sendSuccess(res, "Property deleted");
});
