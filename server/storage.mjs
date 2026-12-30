import {
  mkdirSync,
  writeFileSync,
  renameSync,
  readFileSync,
  statSync,
  existsSync,
  rmSync,
  lstatSync,
} from "node:fs";
import { resolve, dirname, relative, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
export function createFileStorage(root) {
  root = resolve(root);
  function path(key) {
    if (
      typeof key !== "string" ||
      !key ||
      key.includes("\\") ||
      key.includes("\0") ||
      key.startsWith("/") ||
      key.split("/").some((p) => !p || p === "." || p === "..")
    )
      throw new Error("Invalid storage key");
    const file = resolve(root, ...key.split("/"));
    if (relative(root, file).startsWith(".." + sep))
      throw new Error("Invalid storage key");
    let cursor = file;
    while (cursor !== dirname(root)) {
      if (existsSync(cursor) && lstatSync(cursor).isSymbolicLink())
        throw new Error("Storage symlinks are not allowed");
      if (cursor === root) break;
      cursor = dirname(cursor);
    }
    return file;
  }
  return {
    root,
    path,
    exists: (key) => existsSync(path(key)),
    read: (key) => readFileSync(path(key)),
    stat: (key) => statSync(path(key)),
    put(key, bytes) {
      const file = path(key);
      mkdirSync(dirname(file), { recursive: true });
      const temp = file + "." + randomUUID() + ".tmp";
      try {
        writeFileSync(temp, bytes, { flag: "wx", mode: 0o600 });
        renameSync(temp, file);
      } finally {
        rmSync(temp, { force: true });
      }
      return {
        key,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        bytes: Buffer.byteLength(bytes),
      };
    },
    delete: (key) => rmSync(path(key), { force: true }),
  };
}
