import pg from "pg";
import { AsyncLocalStorage } from "node:async_hooks";
import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
pg.types.setTypeParser(20, (value) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n))
    throw new Error("Database integer exceeds safe range");
  return n;
});

// Application SQL uses positional ? parameters; the driver binds values, never interpolates them.
function parameters(sql) {
  let index = 0;
  return sql.replace(/'(?:''|[^'])*'|\?/g, (token) =>
    token === "?" ? "$" + ++index : token,
  );
}
export async function openPostgres(
  connectionString,
  { schema = process.env.DATABASE_SCHEMA || "public" } = {},
) {
  if (!/^[a-z][a-z0-9_]*$/.test(schema))
    throw new Error("Invalid database schema");
  const pool = new pg.Pool({
    connectionString,
    max: 8,
    options: `-c search_path=${schema},public -c timezone=UTC`,
  });
  const context = new AsyncLocalStorage();
  await pool.query("SELECT 1");
  const query = (sql, values = []) => {
    const state = context.getStore();
    const execute = () =>
      (state?.client || pool).query(
        parameters(sql),
        values.map((v) => (v === undefined ? null : v)),
      );
    if (!state) return execute();
    const result = state.tail.then(execute);
    state.tail = result.catch(() => {});
    return result;
  };
  const db = {
    dialect: "postgres",
    pool,
    schema,
    query,
    prepare(sql) {
      return {
        async get(...values) {
          return (await query(sql, values)).rows[0];
        },
        async all(...values) {
          return (await query(sql, values)).rows;
        },
        async run(...values) {
          const r = await query(sql, values);
          return { changes: r.rowCount };
        },
      };
    },
    async exec(sql) {
      await query(sql);
    },
    async transaction(fn) {
      if (context.getStore()) return fn();
      const client = await pool.connect();
      const state = { client, after: [], tail: Promise.resolve() };
      try {
        await client.query("BEGIN");
        const result = await context.run(state, fn);
        await client.query("COMMIT");
        for (const task of state.after) queueMicrotask(task);
        return result;
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    },
    afterCommit(fn) {
      const state = context.getStore();
      if (state) state.after.push(fn);
      else queueMicrotask(fn);
    },
    async close() {
      await pool.end();
    },
  };
  return db;
}
export async function migratePostgres(db) {
  await db.transaction(async () => {
    await db.query("SELECT pg_advisory_xact_lock(782341901)");
    await db.exec(
      "CREATE TABLE IF NOT EXISTS schema_migrations(version TEXT PRIMARY KEY,sha256 TEXT NOT NULL,applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    );
    const dir = new URL("./migrations/", import.meta.url);
    for (const name of (await readdir(dir))
      .filter((n) => n.endsWith(".sql"))
      .sort()) {
      const sql = await readFile(new URL(name, dir), "utf8"),
        sha = createHash("sha256").update(sql).digest("hex");
      const old = await db
        .prepare("SELECT sha256 FROM schema_migrations WHERE version=?")
        .get(name);
      if (old) {
        if (old.sha256 !== sha)
          throw new Error("Applied database migration changed: " + name);
        continue;
      }
      await db.exec(sql);
      await db
        .prepare("INSERT INTO schema_migrations(version,sha256) VALUES(?,?)")
        .run(name, sha);
    }
  });
}

export async function verifySchema(db) {
  if (db.dialect !== "postgres") return;
  const applied = new Map(
    (
      await db.prepare("SELECT version,sha256 FROM schema_migrations").all()
    ).map((r) => [r.version, r.sha256]),
  );
  const dir = new URL("./migrations/", import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => n.endsWith(".sql"))) {
    const sha = createHash("sha256")
      .update(await readFile(new URL(name, dir)))
      .digest("hex");
    if (applied.get(name) !== sha)
      throw new Error(
        "Database release is not ready. Run db:migrate before starting services.",
      );
  }
}
