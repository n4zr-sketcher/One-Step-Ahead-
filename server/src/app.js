import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { statusRoutes } from "./routes/status.js";
import { accountRoutes } from "./routes/accounts.js";
import { resetMailer } from "./adapters/resetMail.js";
import { HttpError } from "./utils/http.js";

export function createApp(config, { sendReset = resetMailer(config) } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: [config.CLIENT_ORIGIN],
      credentials: true,
      allowedHeaders: ["Content-Type", "X-School-Request"],
    }),
  );
  app.use(
    "/api/v1",
    (_req, res, next) => {
      res.set("Cache-Control", "no-store");
      next();
    },
    statusRoutes,
    cookieParser(),
    express.json({ limit: "16kb" }),
    accountRoutes(config, sendReset),
  );
  app.use((_req, res) => res.status(404).json({ error: "not_found" }));
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError)
      return res.status(err.status).json({ error: err.code });
    if (err.type === "entity.too.large")
      return res.status(413).json({ error: "request_too_large" });
    if (err.type === "entity.parse.failed")
      return res.status(400).json({ error: "invalid_json" });
    console.error("School API request failed.");
    res.status(500).json({ error: "internal_error" });
  });
  return app;
}
