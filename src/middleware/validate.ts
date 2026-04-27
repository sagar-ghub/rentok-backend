import { NextFunction, Request, Response } from "express";
import { ZodTypeAny } from "zod";

type Schema = ZodTypeAny;
type Source = "body" | "query" | "params";

const replaceObjectValues = (target: unknown, source: unknown): void => {
  if (!target || typeof target !== "object" || !source || typeof source !== "object") {
    return;
  }
  const targetRecord = target as Record<string, unknown>;
  Object.keys(targetRecord).forEach((key) => {
    delete targetRecord[key];
  });
  Object.assign(targetRecord, source as Record<string, unknown>);
};

export const validate =
  (schema: Schema, source: Source = "body") =>
  (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const result = schema.parse(req[source]);

      if (source === "query" || source === "params") {
        replaceObjectValues(req[source], result);
      } else {
        req.body = result;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
