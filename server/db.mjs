import { randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { openLegacyDatabase } from "./database/legacy.mjs";
import { openPostgres } from "./database/postgres.mjs";

export async function openDatabase(
  path = process.env.DATABASE_URL ||
    process.env.DATABASE_PATH ||
    "data/yolearn.sqlite",
) {
  if (/^postgres(ql)?:/.test(path)) return openPostgres(path);
  const raw = openLegacyDatabase(path),
    context = new AsyncLocalStorage();
  let tail = Promise.resolve();
  const serial = (fn) => {
    if (context.getStore()) return Promise.resolve().then(fn);
    const p = tail.then(fn);
    tail = p.catch(() => {});
    return p;
  };
  const sql = (s) =>
    s
      .replace(/\bseq\b/g, "rowid")
      .replace(/app_now\(\)/g, "CURRENT_TIMESTAMP")
      .replace(/json_value\(([^,]+),'([^']+)'\)/g, "json_extract($1,'$2')");
  const db = {
    dialect: "sqlite",
    prepare(text) {
      return {
        get: (...v) => serial(() => raw.prepare(sql(text)).get(...v)),
        all: (...v) => serial(() => raw.prepare(sql(text)).all(...v)),
        run: (...v) => serial(() => raw.prepare(sql(text)).run(...v)),
      };
    },
    exec: (text) => serial(() => raw.exec(sql(text))),
    transaction(fn) {
      if (context.getStore()) return fn();
      const state = { after: [] };
      return serial(() =>
        context.run(state, async () => {
          raw.exec("BEGIN");
          try {
            const r = await fn();
            raw.exec("COMMIT");
            context.exit(() => {
              for (const task of state.after) queueMicrotask(task);
            });
            return r;
          } catch (e) {
            raw.exec("ROLLBACK");
            throw e;
          }
        }),
      );
    },
    afterCommit(fn) {
      const state = context.getStore();
      if (state) state.after.push(fn);
      else queueMicrotask(fn);
    },
    close: () => serial(() => raw.close()),
  };
  return db;
}
export const id = () => randomUUID();
export async function event(db, userId, kind, title, xp = 0) {
  await db
    .prepare("INSERT INTO events(id,user_id,kind,title,xp) VALUES(?,?,?,?,?)")
    .run(id(), userId, kind, title, xp);
}
