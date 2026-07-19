import { Response } from "express";
import { AuthRequest } from "../../types";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/response";
import { documentService } from "./documents.service";

export const listDocuments = asyncHandler(async (req: AuthRequest, res: Response) => {
  const documents = await documentService.list(
    req.query.entityType as never,
    req.query.entityId as string,
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Documents fetched", { documents });
});

export const uploadDocument = asyncHandler(async (req: AuthRequest, res: Response) => {
  const document = await documentService.upload(
    req.body,
    req.file as never,
    req.user!.userId,
    req.user!.role
  );
  return sendSuccess(res, "Document uploaded", { document }, 201);
});
