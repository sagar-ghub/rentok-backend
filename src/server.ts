import { app } from "./app";
import { connectDB } from "./config/db";
import { env } from "./config/env";
import { logger } from "./config/logger";
import { ledgerService } from "./modules/finance";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Daily rent-charge scheduler. Rent charges are also created lazily whenever
 * a tenant's balance is read or a payment is recorded (syncRentCharges), so
 * this is a safety net that keeps cached dueAmount fields fresh even for
 * tenants nobody looks at.
 */
const startRentChargeScheduler = (): void => {
  const run = async (): Promise<void> => {
    try {
      const result = await ledgerService.generateMonthlyRentCharges();
      logger.info("Rent charge scheduler run complete", result);
    } catch (error) {
      logger.error("Rent charge scheduler run failed", { error });
    }
  };

  // Run shortly after boot, then daily.
  setTimeout(run, 10_000);
  setInterval(run, DAY_MS);
};

const bootstrap = async (): Promise<void> => {
  await connectDB();
  app.listen(env.PORT, () => {
    logger.info(`Server running on port ${env.PORT}`);
  });
  startRentChargeScheduler();
};

bootstrap().catch((error) => {
  logger.error("Failed to bootstrap server", { error });
  process.exit(1);
});
