import { openDatabase as original } from "../server/db.mjs";
import { openPostgres, migratePostgres } from "../server/database/postgres.mjs";
import { randomUUID } from "node:crypto";
export async function openDatabase(path) {
  if (path !== ":memory:" || !process.env.TEST_DATABASE_URL)
    return original(path);
  const schema = "test_" + randomUUID().replaceAll("-", "");
  const admin = await openPostgres(process.env.TEST_DATABASE_URL);
  await admin.exec(`CREATE SCHEMA ${schema}`);
  const db = await openPostgres(process.env.TEST_DATABASE_URL, { schema });
  try {
    await migratePostgres(db);
  } catch (e) {
    await db.close();
    await admin.exec(`DROP SCHEMA ${schema} CASCADE`);
    await admin.close();
    throw e;
  }
  const close = db.close;
  db.close = async () => {
    await close();
    await admin.exec(`DROP SCHEMA ${schema} CASCADE`);
    await admin.close();
  };
  return db;
}
