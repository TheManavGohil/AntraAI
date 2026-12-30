import { configureRuntime } from "../server/runtime.mjs";
import { openDatabase } from "../server/db.mjs";
import { createInvitation } from "../server/password-auth.mjs";
configureRuntime();
const args = Object.fromEntries(
  process.argv.slice(2).map((v) => {
    const i = v.indexOf("=");
    return [v.slice(0, i).replace(/^--/, ""), v.slice(i + 1)];
  }),
);
if (!args.username)
  throw new Error(
    'Use --username=student --name="Student name" [--user-id=existing-id] [--hours=24].',
  );
const db = await openDatabase();
try {
  const result = await createInvitation(db, {
    username: args.username,
    userId: args["user-id"],
    name: args.name,
    email: args.email,
    hours: Number(args.hours || 24),
  });
  const origin = process.env.APP_ORIGIN || "http://localhost:3000";
  console.log(
    "Share privately. This single-use invitation also resets an existing password.",
  );
  console.log(
    JSON.stringify(
      { ...result, url: origin + "/#invite=" + result.token },
      null,
      2,
    ),
  );
} finally {
  await db.close();
}
