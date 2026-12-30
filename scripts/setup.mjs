import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error("Use Node.js 22.13 or newer.");
  process.exit(1);
}
if (!existsSync(".env")) {
  const template = readFileSync(".env.example", "utf8");
  writeFileSync(
    ".env",
    template.replace(
      "AUTH_SECRET=",
      "AUTH_SECRET=" + randomBytes(32).toString("hex"),
    ),
    { flag: "wx", mode: 0o600 },
  );
  console.log("Created private .env with a fresh authentication secret.");
} else console.log("Existing .env preserved.");
mkdirSync("data", { recursive: true });
console.log(
  "Add GEMINI_API_KEY (or OPENAI_API_KEY with AI_PROVIDER=openai) to .env to enable live teaching. Add SMTP settings for email delivery.",
);
console.log(
  "Download textbooks with npm run books:download, then index them with npm run books:import.",
);
console.log("Start the app with npm run dev, then open http://localhost:3000.");
