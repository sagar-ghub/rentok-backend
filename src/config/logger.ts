import { createLogger, format, transports } from "winston";
import { TransformableInfo } from "logform";
import { env } from "./env";

export const logger = createLogger({
  level: env.NODE_ENV === "production" ? "info" : "debug",
  format: format.combine(
    format.timestamp(),
    format.errors({ stack: true }),
    format.json()
  ),
  defaultMeta: { service: "rentok-backend" },
  transports: [
    new transports.Console({
      format:
        env.NODE_ENV === "production"
          ? format.json()
          : format.combine(
              format.colorize(),
              format.timestamp(),
              format.printf((info: TransformableInfo) => {
                const { level, message, timestamp, ...meta } = info;
                const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : "";
                return `${timestamp} [${level}] ${message}${metaStr}`;
              })
            ),
    }),
  ],
});
