import { configureRuntime } from "../server/runtime.mjs";
import { openDatabase } from "../server/db.mjs";
import { migratePostgres } from "../server/database/postgres.mjs";
configureRuntime();
const db = await openDatabase();
try {
  if (db.dialect !== "postgres")
    throw new Error("Set DATABASE_URL to PostgreSQL.");
  await migratePostgres(db);
  console.log("Database migrations are current.");
} finally {
  await db.close();
}
