import mongoose from "mongoose";
import { env } from "./env";
import { logger } from "./logger";

/**
 * One-time migrations that must run BEFORE Mongoose builds indexes, because
 * the schema now declares indexes that conflict with what an existing
 * deployment may already have:
 *  - refreshtokens.expiresAt_1 changed from a plain index to a TTL index
 *    (same key, different options → IndexOptionsConflict unless dropped).
 *  - dashboardsnapshots gained a unique (month, generatedBy) index, but the
 *    old code wrote one snapshot per dashboard view → duplicates must be
 *    removed or the unique index can never build.
 * All steps are idempotent and safe on a fresh database.
 */
const runIndexMigrations = async (): Promise<void> => {
  const db = mongoose.connection.db;
  if (!db) return;

  try {
    const refreshTokens = db.collection("refreshtokens");
    const indexes = await refreshTokens.indexes().catch(() => []);
    const expiresIdx = indexes.find(
      (idx) => JSON.stringify(idx.key) === JSON.stringify({ expiresAt: 1 })
    );
    if (expiresIdx && expiresIdx.expireAfterSeconds === undefined) {
      await refreshTokens.dropIndex(expiresIdx.name as string);
      logger.info("Dropped legacy non-TTL refreshtokens.expiresAt index");
    }
  } catch (error) {
    logger.warn("refreshtokens index migration skipped", { error });
  }

  try {
    const snapshots = db.collection("dashboardsnapshots");
    const dupes = await snapshots
      .aggregate<{ _id: { month: string; generatedBy: unknown }; ids: mongoose.Types.ObjectId[] }>([
        // $sort before $group so $push collects ids oldest-first and
        // slice(0, -1) below really keeps the newest snapshot.
        { $sort: { _id: 1 } },
        {
          $group: {
            _id: { month: "$month", generatedBy: "$generatedBy" },
            ids: { $push: "$_id" },
            count: { $sum: 1 },
          },
        },
        { $match: { count: { $gt: 1 } } },
      ])
      .toArray();
    for (const group of dupes) {
      // keep the most recent snapshot (last inserted id), remove the rest
      const stale = group.ids.slice(0, -1);
      await snapshots.deleteMany({ _id: { $in: stale } });
    }
    if (dupes.length) {
      logger.info("Deduplicated dashboard snapshots", { groups: dupes.length });
    }
  } catch (error) {
    logger.warn("dashboardsnapshots dedupe skipped", { error });
  }
};

export const connectDB = async (): Promise<void> => {
  try {
    await mongoose.connect(env.MONGO_URI);
    logger.info("MongoDB connected");
    await runIndexMigrations();
  } catch (error) {
    logger.error("MongoDB connection failed", { error });
    process.exit(1);
  }
};
