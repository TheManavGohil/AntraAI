import { randomUUID } from "node:crypto";
export async function withLease(db, key, fn, { ttl = 120000 } = {}) {
  const owner = randomUUID();
  const claim = await db
    .prepare(
      "INSERT INTO operation_leases(key,owner,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET owner=excluded.owner,expires=excluded.expires WHERE operation_leases.expires<?",
    )
    .run(key, owner, Date.now() + ttl, Date.now());
  if (!claim.changes)
    throw Object.assign(
      new Error("This operation is already running. Please try again shortly."),
      { status: 409, expose: true, retryAfter: 2 },
    );
  let lost = false;
  const timer = setInterval(
    () =>
      db
        .prepare(
          "UPDATE operation_leases SET expires=? WHERE key=? AND owner=?",
        )
        .run(Date.now() + ttl, key, owner)
        .then((r) => {
          if (!r.changes) lost = true;
        })
        .catch(() => {
          lost = true;
        }),
    Math.floor(ttl / 3),
  );
  timer.unref();
  try {
    return await fn(async () => {
      const row = await db
        .prepare("SELECT owner,expires FROM operation_leases WHERE key=?")
        .get(key);
      if (lost || !row || row.owner !== owner || row.expires <= Date.now())
        throw Object.assign(new Error("Operation interrupted. Please retry."), {
          status: 409,
          expose: true,
        });
    });
  } finally {
    clearInterval(timer);
    await db
      .prepare("DELETE FROM operation_leases WHERE key=? AND owner=?")
      .run(key, owner);
  }
}
