import multer from "multer";
import { Router } from "express";
import { protect } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { listDocuments, uploadDocument } from "./documents.controller";
import { documentFilterSchema, uploadDocumentSchema } from "./documents.schema";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

export const documentRouter = Router();

documentRouter.use(protect);
documentRouter.get("/", validate(documentFilterSchema, "query"), listDocuments);
documentRouter.post(
  "/upload",
  upload.single("file"),
  validate(uploadDocumentSchema),
  uploadDocument
);
