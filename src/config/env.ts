import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(5000),
    MONGO_URI: z.string().min(1, "MONGO_URI is required"),
    JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 chars"),
    JWT_EXPIRES_IN: z.string().default("15m"),
    JWT_REFRESH_SECRET: z
      .string()
      .min(16, "JWT_REFRESH_SECRET must be at least 16 chars"),
    JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
    REDIS_HOST: z.string().default("localhost"),
    REDIS_PORT: z.coerce.number().int().positive().default(6379),
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    CARETAKER_TEMP_PASSWORD: z.string().min(6).optional(),
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV !== "production") {
      return;
    }

    if (!value.CARETAKER_TEMP_PASSWORD) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CARETAKER_TEMP_PASSWORD"],
        message: "CARETAKER_TEMP_PASSWORD is required in production",
      });
      return;
    }

    if (value.CARETAKER_TEMP_PASSWORD.length < 12) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CARETAKER_TEMP_PASSWORD"],
        message: "CARETAKER_TEMP_PASSWORD must be at least 12 chars in production",
      });
    }
  });

const parsedEnv = envSchema.parse(process.env);

export const env = {
  ...parsedEnv,
  CARETAKER_TEMP_PASSWORD: parsedEnv.CARETAKER_TEMP_PASSWORD ?? "ChangeMe123",
};

export type Env = typeof env;
