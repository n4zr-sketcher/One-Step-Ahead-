import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { statusRoutes } from "./routes/status.js";
import { accountRoutes } from "./routes/accounts.js";
import { adminRoutes } from "./routes/admin.js";
import { sessionRoutes } from "./routes/sessions.js";
import { attendanceRoutes } from "./routes/attendance.js";
import { homeworkRoutes } from "./routes/homework.js";
import { resultsRoutes } from "./routes/results.js";
import { accountService } from "./services/accounts.js";
import { messageRoutes } from "./routes/messages.js";
import { createEmailService } from "./services/email.js";
import { googleRoutes } from "./routes/google.js";
import { googleService } from "./services/google.js";
import { aiRoutes } from "./routes/ai.js";
import { aiService } from "./services/ai.js";
import { HttpError } from "./utils/http.js";

/**
 * `email` is the shared email service (tests inject one with a mock transport).
 * Password-reset email needs a ready email service; otherwise forgot-password
 * answers 503.
 */
export function createApp(
  config,
  {
    google = googleService(config),
    email = createEmailService(config, { jobHooks: [google.enqueueForJob] }),
    ai = aiService(config),
  } = {},
) {
  const app = express();
  const sendReset = email.available
    ? (args) => email.sendPasswordReset(args)
    : null;
  const accounts = accountService(config, sendReset);
  app.locals.email = email;
  app.disable("x-powered-by");
  if (config.TRUST_PROXY) app.set("trust proxy", config.TRUST_PROXY);
  app.use(helmet());
  app.use(
    cors({
      origin: config.CLIENT_ORIGINS ?? [config.CLIENT_ORIGIN],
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
    sessionRoutes(config, accounts),
    attendanceRoutes(config, accounts),
    homeworkRoutes(config, accounts),
    resultsRoutes(config, accounts),
    messageRoutes(config, accounts, email),
    googleRoutes(config, accounts, google),
    aiRoutes(config, accounts, ai),
    adminRoutes(config, accounts),
    accountRoutes(config, accounts),
  );
  // Hosted on one service (e.g. Render): serve the built web app from the
  // same origin as the API, with the single-page app's index.html as fallback.
  const webApp = fileURLToPath(new URL("../../client/dist", import.meta.url));
  if (config.NODE_ENV === "production" && existsSync(webApp + "/index.html")) {
    app.use(express.static(webApp, { index: false, maxAge: "1h" }));
    app.get(/^\/(?!api\/).*/, (_req, res) =>
      res.sendFile(webApp + "/index.html"),
    );
  }
  app.use((_req, res) => res.status(404).json({ error: "not_found" }));
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError)
      return res.status(err.status).json({ ...err.details, error: err.code });
    if (err.type === "entity.too.large")
      return res.status(413).json({ error: "request_too_large" });
    if (err.type === "entity.parse.failed")
      return res.status(400).json({ error: "invalid_json" });
    console.error("School API request failed.");
    res.status(500).json({ error: "internal_error" });
  });
  return app;
}
