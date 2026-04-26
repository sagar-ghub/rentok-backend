import { NextFunction, Request, Response } from "express";
import { ZodTypeAny } from "zod";

type Schema = ZodTypeAny;
type Source = "body" | "query" | "params";

export const validate =
  (schema: Schema, source: Source = "body") =>
  (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const result = schema.parse(req[source]);
      req[source] = result;
      next();
    } catch (error) {
      next(error);
    }
  };
