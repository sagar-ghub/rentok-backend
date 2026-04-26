import { app } from "./app";
import { connectDB } from "./config/db";
import { env } from "./config/env";
import { logger } from "./config/logger";

const bootstrap = async (): Promise<void> => {
  await connectDB();
  app.listen(env.PORT, () => {
    logger.info(`Server running on port ${env.PORT}`);
  });
};

bootstrap().catch((error) => {
  logger.error("Failed to bootstrap server", { error });
  process.exit(1);
});
