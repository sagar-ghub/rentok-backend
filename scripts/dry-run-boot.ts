/**
 * Boots the real API server against an in-memory MongoDB (no docker/mongod
 * install needed). Dev-only harness for end-to-end journey testing.
 *
 *   npx tsx scripts/dry-run-boot.ts
 */
import { MongoMemoryServer } from "mongodb-memory-server";

const main = async (): Promise<void> => {
  const mongod = await MongoMemoryServer.create({
    instance: { dbName: "rentok" },
  });

  process.env.NODE_ENV = "development";
  process.env.PORT = process.env.PORT ?? "5050";
  process.env.MONGO_URI = mongod.getUri("rentok");
  process.env.JWT_SECRET = "dry-run-secret-0123456789abcdef";
  process.env.JWT_REFRESH_SECRET = "dry-run-refresh-0123456789abcdef";
  process.env.JWT_EXPIRES_IN = "15m";
  process.env.JWT_REFRESH_EXPIRES_IN = "7d";

  // eslint-disable-next-line no-console
  console.log(`[dry-run] in-memory mongo at ${process.env.MONGO_URI}`);

  await import("../src/server");
};

main().catch((error) => {
  // eslint-disable-next-line no-console
  console.error("[dry-run] failed to boot", error);
  process.exit(1);
});
