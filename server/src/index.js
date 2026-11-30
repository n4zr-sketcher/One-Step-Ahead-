import mongoose from "mongoose";
import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { connectDatabase } from "./config/database.js";
import { mailSettings } from "./adapters/mailTransport.js";
import { createEmailService } from "./services/email.js";
import { googleService } from "./services/google.js";
import { googleSettings } from "./adapters/google.js";
import { aiProviders } from "./adapters/ai.js";
import { describeEmail, startEmailWorker } from "./jobs/emailWorker.js";
import {
  connectLocal,
  ensureLocalEnv,
  seedIfEmpty,
} from "./config/localDev.js";

// Render sets RENDER=true. Hosted servers never create .env, start a local
// database or seed: they need MONGODB_URI and the other values from the host.
const hosted = process.env.RENDER === "true";

async function main() {
  if (!hosted) ensureLocalEnv();
  const config = loadConfig();
  const production = config.NODE_ENV === "production" || hosted;
  // In development this also starts the local replica set if it isn't running.
  const stopDatabase = production
    ? await connectDatabase(config.MONGODB_URI).then(() => async () => {})
    : await connectLocal(config, connectDatabase);
  const google = googleService(config);
  const email = createEmailService(config, {
    jobHooks: [google.enqueueForJob],
  });
  let worker = null;
  const shutdown = async () => {
    await worker?.stop();
    await mongoose.disconnect();
    await stopDatabase();
  };
  try {
    if (!production) await seedIfEmpty(config);
  } catch (error) {
    await shutdown();
    throw error;
  }
  const host = production ? "0.0.0.0" : "127.0.0.1";
  // Express 5 also calls this callback with the error when listening fails.
  const mail = mailSettings(config);
  console.info(describeEmail(email, mail.missing, mail.provider));
  if (email.available)
    // Checked in the background: a Gmail problem never stops the API starting.
    email
      .verify()
      .then((r) =>
        console.info(
          r.ok
            ? "Gmail SMTP login verified."
            : "Gmail SMTP login failed (" +
                r.code +
                "). Emails stay queued until this is fixed.",
        ),
      );
  const g = googleSettings(config);
  console.info(
    g.available
      ? "Google Calendar and Tasks: configured."
      : "Google Calendar and Tasks are off (missing " +
          g.missing.join(", ") +
          ").",
  );
  const ai = Object.values(aiProviders(config));
  console.info(
    ai.length
      ? "AI assistant: " + ai.map((p) => p.label).join(" and ") + " configured."
      : "AI assistant is off (set GEMINI_API_KEY and GEMINI_MODEL, or NVIDIA_API_KEY and NVIDIA_MODEL).",
  );
  if (config.EMAIL_WORKER)
    worker = startEmailWorker(email, config, console, google);
  const server = createApp(config, { email, google }).listen(
    config.PORT,
    host,
    (error) => {
      if (!error)
        console.info(
          "School API listening on http://" + host + ":" + config.PORT,
        );
    },
  );
  server.on("error", async () => {
    console.error(
      "Unable to listen on port " +
        config.PORT +
        ". Is the API already running?",
    );
    await shutdown();
    process.exitCode = 1;
  });
  const stop = () => server.close(shutdown);
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

main().catch((error) => {
  console.error(
    error.message.startsWith("Invalid configuration:")
      ? error.message
      : "API startup failed. Check the MongoDB connection and configuration.",
  );
  process.exitCode = 1;
});
