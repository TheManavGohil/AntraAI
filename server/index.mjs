import { configureRuntime } from "./runtime.mjs";
configureRuntime();
import { createApp } from "./app.mjs";
import { resolve } from "node:path";
import express from "express";
const { app, db, chapters, bookLibrary } = await createApp();
let vite;
if (process.env.NODE_ENV === "production") {
  app.use(express.static(resolve("dist")));
  app.get("/{*path}", (_req, res) => res.sendFile(resolve("dist/index.html")));
} else {
  const { createServer } = await import("vite");
  vite = await createServer({
    server: {
      middlewareMode: true,
    },
    appType: "spa",
  });
  app.use(vite.middlewares);
}
const port = Number(process.env.PORT || 3000);
const server = app.listen(port, process.env.HOST || "127.0.0.1", () =>
  console.log(`AntraAI is ready at http://localhost:${port}`),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () =>
    server.close(async () => {
      await vite?.close();
      await chapters.close();
      bookLibrary.close();
      await db.close();
      process.exit(0);
    }),
  );
