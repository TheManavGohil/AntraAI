import { installPasswordAuth } from "./password-auth.mjs";
import {
  randomBytes,
  randomInt,
  createHash,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { createMailTransport } from "./email.mjs";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { id, event } from "./db.mjs";
import { brand } from "../shared/brand.mjs";
const digest = (value) => createHash("sha256").update(value).digest("hex");
const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((s) => s.toLowerCase());
export function installAuth(app, db, config = {}) {
  const production = config.production ?? process.env.NODE_ENV === "production";
  const secret =
    config.secret || process.env.AUTH_SECRET || randomBytes(32).toString("hex");
  const mode = config.mode || process.env.AUTH_MODE || "email-otp";
  if (!["email-otp", "invite-password"].includes(mode))
    throw new Error("Invalid AUTH_MODE.");
  const smtp = mode === "email-otp" && process.env.SMTP_HOST;
  const transport = smtp ? createMailTransport() : null;
  if (production && !process.env.AUTH_SECRET)
    throw new Error("Production requires AUTH_SECRET.");
  if (production && mode === "email-otp" && !smtp)
    throw new Error("Email login requires SMTP_HOST.");
  const hashCode = (email, code) =>
    createHmac("sha256", secret).update(`${email}:${code}`).digest("hex");
  const deliver =
    config.deliver ||
    (smtp
      ? async (email, code) => {
          await transport.sendMail({
            from: process.env.SMTP_FROM,
            to: email,
            subject: `Your ${brand.name} sign-in code`,
            text: `Your verification code is ${code}. It expires in 10 minutes. If you did not request it, ignore this email.`,
          });
        }
      : async (email, code) =>
          console.log(`[Development sign-in] ${email}: ${code}`));
  app.use("/api", async (req, res, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const origin = req.get("origin");
      if (
        origin &&
        origin !== (process.env.APP_ORIGIN || "http://localhost:3000")
      )
        return res.status(403).json({
          error: "Unexpected request origin.",
        });
      if (req.get("sec-fetch-site") === "cross-site")
        return res.status(403).json({
          error: "Cross-site request rejected.",
        });
    }
    const token = req.headers.cookie
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("yl_session="))
      ?.slice(11);
    if (token)
      req.user = await db
        .prepare(
          "SELECT u.* FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?",
        )
        .get(digest(token), Date.now());
    next();
  });
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.requestLimit ?? 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: "Too many sign-in attempts. Please try again later.",
    },
  });
  const issueSession = async (res, user) => {
    const token = randomBytes(32).toString("hex");
    await db
      .prepare(
        "INSERT INTO auth_sessions(token_hash,user_id,expires) VALUES(?,?,?)",
      )
      .run(digest(token), user.id, Date.now() + 7 * 86400000);
    res.cookie("yl_session", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: production,
      maxAge: 7 * 86400000,
      path: "/",
    });
  };
  if (mode === "invite-password")
    installPasswordAuth(app, db, { limit, issueSession });
  app.use(["/api/auth/request", "/api/auth/verify"], (_req, res, next) =>
    mode === "email-otp"
      ? next()
      : res.status(404).json({ error: "Email login is disabled." }),
  );
  app.post("/api/auth/request", limit, async (req, res) => {
    const email = emailSchema.parse(req.body.email);
    const old = await db.prepare("SELECT * FROM otps WHERE email=?").get(email);
    if (old && Date.now() - old.sent_at < 60000)
      return res.status(429).json({
        error: "Wait a minute before requesting another code.",
      });
    const code = String(randomInt(100000, 1000000));
    await db
      .prepare(
        "INSERT INTO otps(email,hash,expires,attempts,sent_at) VALUES(?,?,?,0,?) ON CONFLICT(email) DO UPDATE SET hash=excluded.hash,expires=excluded.expires,attempts=0,sent_at=excluded.sent_at",
      )
      .run(email, hashCode(email, code), Date.now() + 600000, Date.now());
    try {
      await deliver(email, code);
    } catch {
      await db.prepare("DELETE FROM otps WHERE email=?").run(email);
      return res.status(502).json({
        error: "The code could not be delivered. Please try again.",
      });
    }
    res.json({
      sent: true,
      delivery: smtp ? "email" : "server-terminal",
      expiresIn: 600,
    });
  });
  app.post("/api/auth/verify", limit, async (req, res) => {
    const { email, code } = z
      .object({
        email: emailSchema,
        code: z.string().regex(/^\d{6}$/),
      })
      .parse(req.body);
    const result = await db.transaction(async () => {
      const record = await db
        .prepare(
          "SELECT * FROM otps WHERE email=?" +
            (db.dialect === "postgres" ? " FOR UPDATE" : ""),
        )
        .get(email);
      if (!record || record.expires < Date.now() || record.attempts >= 5)
        return {
          error: "Code expired or too many attempts. Request a new code.",
        };
      await db
        .prepare("UPDATE otps SET attempts=attempts+1 WHERE email=?")
        .run(email);
      if (
        !timingSafeEqual(
          Buffer.from(record.hash),
          Buffer.from(hashCode(email, code)),
        )
      )
        return { error: "Incorrect verification code." };
      await db.prepare("DELETE FROM otps WHERE email=?").run(email);
      const uid = id();
      await db
        .prepare(
          "INSERT INTO users(id,email,name,board,grade,medium) VALUES(?,?,?,'Maharashtra State Board',9,'English') ON CONFLICT(email) DO NOTHING",
        )
        .run(uid, email, email.split("@")[0]);
      const user = await db
        .prepare("SELECT * FROM users WHERE email=?")
        .get(email);
      if (user.id === uid)
        await event(db, uid, "account", "Welcome to your learning space");
      return { user };
    });
    if (result.error) return res.status(400).json({ error: result.error });
    const { user } = result;
    await issueSession(res, user);
    res.json({
      user,
    });
  });
  app.post("/api/auth/logout", async (req, res) => {
    const token = req.headers.cookie
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("yl_session="))
      ?.slice(11);
    if (token)
      await db
        .prepare("DELETE FROM auth_sessions WHERE token_hash=?")
        .run(digest(token));
    res
      .clearCookie("yl_session", {
        path: "/",
      })
      .json({
        ok: true,
      });
  });
  app.get("/api/me", (req, res) =>
    res.json({
      user: req.user || null,
    }),
  );
}
export const requireUser = (req, res, next) =>
  req.user
    ? next()
    : res.status(401).json({
        error: "Please sign in to continue.",
      });
