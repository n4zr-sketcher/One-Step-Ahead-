import mongoose from "mongoose";
import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { connectDatabase } from "./config/database.js";
import {
  connectLocal,
  ensureLocalEnv,
  seedIfEmpty,
} from "./config/localDev.js";

async function main() {
  ensureLocalEnv();
  const config = loadConfig();
  // In development this also starts the local replica set if it isn't running.
  const stopDatabase = await connectLocal(config, connectDatabase);
  const shutdown = async () => {
    await mongoose.disconnect();
    await stopDatabase();
  };
  try {
    if (config.NODE_ENV !== "production") await seedIfEmpty(config);
  } catch (error) {
    await shutdown();
    throw error;
  }
  const host = config.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1";
  // Express 5 also calls this callback with the error when listening fails.
  const server = createApp(config).listen(config.PORT, host, (error) => {
    if (!error)
      console.info(
        "School API listening on http://" + host + ":" + config.PORT,
      );
  });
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
