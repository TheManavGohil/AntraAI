import { configureRuntime } from "../server/runtime.mjs";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../server/db.mjs";
import { openLegacyDatabase } from "../server/database/legacy.mjs";
import { mkdtempSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
export async function importSqlite(db, sourcePath) {
  if (db.dialect !== "postgres")
    throw new Error("Target must be PostgreSQL. Run db:migrate first.");
  const temp = mkdtempSync(join(tmpdir(), "antraai-import-"));
  let source;
  try {
    // Source must be a consistent backup, never a live WAL database file.
    const path = join(temp, "source.sqlite");
    copyFileSync(sourcePath, path);
    source = openLegacyDatabase(path);
    if (source.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
      throw new Error("SQLite backup failed integrity verification");
    const ignored = new Set([
      "otps",
      "auth_sessions",
      "operation_leases",
      "auth_invitations",
    ]);
    const tables = source
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid",
      )
      .all()
      .map((r) => r.name);
    const counts = {};
    await db.transaction(async () => {
      for (const table of tables) {
        if (!/^[a-z_]+$/.test(table))
          throw new Error("Unexpected source table");
        const count = await db
          .prepare(`SELECT COUNT(*) AS n FROM ${table}`)
          .get();
        if (count.n)
          throw new Error("Import requires an empty target database.");
      }
      for (const table of tables) {
        if (ignored.has(table)) continue;
        const rows = source
          .prepare(`SELECT * FROM ${table} ORDER BY rowid`)
          .all();
        const columns = source
          .prepare(`PRAGMA table_info(${table})`)
          .all()
          .map((c) => c.name);
        if (columns.some((c) => !/^[a-z_]+$/.test(c)))
          throw new Error("Unexpected source column");
        for (const row of rows)
          await db
            .prepare(
              `INSERT INTO ${table}(${columns.join(",")}) VALUES(${columns.map(() => "?").join(",")})`,
            )
            .run(...columns.map((c) => row[c]));
        const restored = await db
          .prepare(`SELECT ${columns.join(",")} FROM ${table} ORDER BY seq`)
          .all();
        const checksum = (items) =>
          createHash("sha256")
            .update(
              JSON.stringify(items.map((row) => columns.map((c) => row[c]))),
            )
            .digest("hex");
        if (checksum(restored) !== checksum(rows))
          throw new Error("Imported row verification failed for " + table);
        counts[table] = rows.length;
      }
      await db
        .prepare(
          "UPDATE chapter_jobs SET status='queued',owner_id=NULL,owner_pid=NULL,lease_until=NULL,available_at=0,attempts=0 WHERE status='running'",
        )
        .run();
    });
    return counts;
  } finally {
    source?.close();
    rmSync(temp, { recursive: true, force: true });
  }
}
if (
  process.argv[1] &&
  import.meta.url === new URL("file://" + process.argv[1]).href
) {
  configureRuntime();
  const source = process.argv[2];
  if (!source) throw new Error("Pass a consistent SQLite backup path.");
  const db = await openDatabase();
  try {
    const counts = await importSqlite(db, source);
    console.log("Imported and verified row counts:", counts);
    console.log("Old sessions and OTPs were intentionally invalidated.");
  } finally {
    await db.close();
  }
}
