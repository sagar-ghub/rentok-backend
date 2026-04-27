import { NextFunction, Request, Response } from "express";
import { ZodTypeAny } from "zod";

type Schema = ZodTypeAny;
type Source = "body" | "query" | "params";

const assignValidatedSource = (req: Request, source: Source, value: unknown): void => {
  try {
    Object.defineProperty(req, source, {
      value,
      writable: true,
      configurable: true,
      enumerable: true,
    });
  } catch {
    (req as unknown as Record<string, unknown>)[source] = value;
  }
};

export const validate =
  (schema: Schema, source: Source = "body") =>
  (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const result = schema.parse(req[source]);
      assignValidatedSource(req, source, result);
      next();
    } catch (error) {
      next(error);
    }
  };
