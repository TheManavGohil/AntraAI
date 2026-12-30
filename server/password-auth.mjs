import {
  scrypt as derive,
  randomBytes,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { id, event } from "./db.mjs";
const scrypt = promisify(derive),
  digest = (v) => createHash("sha256").update(v).digest("hex");
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9][a-z0-9._-]{2,39}$/,
    "Use 3–40 letters, numbers, dots, underscores or hyphens.",
  );
const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(128);
export async function hashPassword(password) {
  passwordSchema.parse(password);
  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt-v2$${salt}$${hash.toString("hex")}`;
}
async function verifyPassword(password, stored) {
  const parts = (stored || "").split("$"),
    valid =
      parts.length === 3 &&
      ["scrypt-v1", "scrypt-v2"].includes(parts[0]) &&
      /^[a-f0-9]{32}$/.test(parts[1]) &&
      /^[a-f0-9]{128}$/.test(parts[2]);
  const hash = await scrypt(
    password,
    valid ? parts[1] : "00000000000000000000000000000000",
    64,
    {
      N: valid && parts[0] === "scrypt-v1" ? 16384 : 32768,
      r: 8,
      p: valid && parts[0] === "scrypt-v1" ? 1 : 3,
      maxmem: 64 * 1024 * 1024,
    },
  );
  return valid && timingSafeEqual(hash, Buffer.from(parts[2], "hex"));
}
const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status, expose: true });
export async function createInvitation(
  db,
  { username, userId, email, name = "Student", hours = 24 },
) {
  username = usernameSchema.parse(username);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 168)
    throw fail("Invitation duration must be between 0 and 168 hours.");
  const token = randomBytes(32).toString("base64url");
  return db.transaction(async () => {
    const existing = await db
      .prepare("SELECT user_id FROM auth_credentials WHERE username=?")
      .get(username);
    if (existing && existing.user_id !== userId)
      throw fail("Username is already in use.");
    let user;
    if (userId) {
      user = await db
        .prepare(
          "SELECT * FROM users WHERE id=?" +
            (db.dialect === "postgres" ? " FOR UPDATE" : ""),
        )
        .get(userId);
      if (!user) throw fail("Existing student ID not found.");
    } else {
      const uid = id();
      if (
        email &&
        (await db.prepare("SELECT id FROM users WHERE email=?").get(email))
      )
        throw fail(
          "Link this invitation with the existing user ID to preserve ownership.",
        );
      await db
        .prepare("INSERT INTO users(id,email,name) VALUES(?,?,?)")
        .run(
          uid,
          email || `${uid}@pilot.invalid`,
          name.trim().slice(0, 80) || "Student",
        );
      user = await db.prepare("SELECT * FROM users WHERE id=?").get(uid);
      await event(db, uid, "account", "Welcome to your learning space");
    }
    const current = await db
      .prepare("SELECT username FROM auth_credentials WHERE user_id=?")
      .get(user.id);
    if (current && current.username !== username)
      throw fail("Reset invitations must retain the current username.");
    await db
      .prepare("DELETE FROM auth_invitations WHERE user_id=?")
      .run(user.id);
    await db
      .prepare(
        "INSERT INTO auth_invitations(token_hash,user_id,username,expires) VALUES(?,?,?,?)",
      )
      .run(digest(token), user.id, username, Date.now() + hours * 3600000);
    return { userId: user.id, username, token, expiresInHours: hours };
  });
}
export function installPasswordAuth(app, db, { limit, issueSession }) {
  app.post("/api/auth/login", limit, async (req, res) => {
    const p = z
      .object({
        username: usernameSchema,
        password: z.string().min(1).max(128),
      })
      .parse(req.body);
    const credential = await db
      .prepare("SELECT * FROM auth_credentials WHERE username=?")
      .get(p.username);
    if (!(await verifyPassword(p.password, credential?.password_hash)))
      throw fail("Username or password is incorrect.", 401);
    const user = await db.transaction(async () => {
      const current = await db
        .prepare(
          "SELECT password_hash FROM auth_credentials WHERE user_id=?" +
            (db.dialect === "postgres" ? " FOR UPDATE" : ""),
        )
        .get(credential.user_id);
      if (current?.password_hash !== credential.password_hash)
        throw fail("Username or password is incorrect.", 401);
      const user = await db
        .prepare("SELECT * FROM users WHERE id=?")
        .get(credential.user_id);
      await issueSession(res, user);
      return user;
    });
    res.json({ user });
  });
  app.post("/api/auth/activate", limit, async (req, res) => {
    const p = z
      .object({
        token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
        password: passwordSchema,
      })
      .parse(req.body);
    const passwordHash = await hashPassword(p.password);
    const user = await db.transaction(async () => {
      const invitation = await db
        .prepare(
          "SELECT * FROM auth_invitations WHERE token_hash=?" +
            (db.dialect === "postgres" ? " FOR UPDATE" : ""),
        )
        .get(digest(p.token));
      if (!invitation || invitation.used_at || invitation.expires <= Date.now())
        throw fail("This invitation is invalid, expired or already used.");
      const changed = await db
        .prepare(
          "UPDATE auth_invitations SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires>?",
        )
        .run(Date.now(), digest(p.token), Date.now());
      if (!changed.changes)
        throw fail("This invitation has already been used.");
      await db
        .prepare(
          "INSERT INTO auth_credentials(user_id,username,password_hash) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET password_hash=excluded.password_hash,updated_at=app_now()",
        )
        .run(invitation.user_id, invitation.username, passwordHash);
      await db
        .prepare("DELETE FROM auth_sessions WHERE user_id=?")
        .run(invitation.user_id);
      const user = await db
        .prepare("SELECT * FROM users WHERE id=?")
        .get(invitation.user_id);
      await issueSession(res, user);
      return user;
    });
    res.json({ user });
  });
}
