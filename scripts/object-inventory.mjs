import { readdirSync, lstatSync, createReadStream } from "node:fs";
import { join, relative } from "node:path";
import { createHash } from "node:crypto";
export async function inventory(root) {
  const files = [];
  async function visit(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const file = join(dir, entry.name),
        stat = lstatSync(file);
      if (stat.isSymbolicLink())
        throw new Error("Refusing to inventory a symlink");
      if (stat.isDirectory()) await visit(file);
      else if (stat.isFile()) {
        const hash = createHash("sha256");
        for await (const chunk of createReadStream(file)) hash.update(chunk);
        files.push({
          key: relative(root, file).split("\\").join("/"),
          bytes: stat.size,
          sha256: hash.digest("hex"),
        });
      } else throw new Error("Unexpected storage entry");
    }
  }
  await visit(root);
  return files;
}
if (process.argv[1]?.endsWith("/object-inventory.mjs")) {
  const root = process.argv[2];
  if (!root) throw new Error("Pass an object storage directory.");
  console.log(
    JSON.stringify({ version: 1, files: await inventory(root) }, null, 2),
  );
}
