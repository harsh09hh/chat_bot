import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { config, readEnvKey } from "./config";
import { connectDb } from "./db";
import { initMemory } from "./memory";
import { authRouter } from "./routes/auth";
import { createChatRouter } from "./routes/chat";
import { conversationsRouter } from "./routes/conversations";
import { projectsRouter } from "./routes/projects";
import { buildRegistry } from "./providers/registry";

const registry = buildRegistry(readEnvKey);

const app = express();
// `credentials` lets the browser send the httpOnly refresh-token cookie, which
// requires naming the allowed origins explicitly (a wildcard is rejected).
app.use(cors({ origin: config.clientOrigins, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.use("/api/auth", authRouter);
app.use("/api/conversations", conversationsRouter);
app.use("/api/projects", projectsRouter);
app.use("/api/chat", createChatRouter(registry));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, providers: registry.providers() });
});

app.get("/api/models", (_req, res) => {
  res.json({ providers: registry.providers(), models: registry.listModels() });
});

// Auth needs the database, so don't accept traffic until it is connected.
connectDb()
  .then(() => initMemory())
  .then(() => {
    app.listen(config.port, () => {
      for (const p of registry.providers()) {
        console.log(
          p.configured
            ? `[providers] ${p.name}: ${p.modelCount} models (${p.envVar} set)`
            : `[providers] ${p.name}: not configured. Set ${p.envVar} in server/.env (get a key at ${p.keyUrl})`,
        );
      }
      console.log(`Server running on http://localhost:${config.port}`);
    });
  })
  .catch((err: Error) => {
    console.error(`[mongo] could not connect: ${err.message}`);
    process.exit(1);
  });
