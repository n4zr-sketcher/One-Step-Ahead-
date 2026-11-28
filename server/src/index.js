import mongoose from "mongoose";
import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { connectDatabase } from "./config/database.js";

async function main() {
  const config = loadConfig();
  await connectDatabase(config.MONGODB_URI);
  const host = config.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1";
  const server = createApp(config).listen(config.PORT, host, () => {
    console.info("School API listening on port", config.PORT);
  });
  server.on("error", async () => {
    console.error("Unable to listen on the configured port.");
    await mongoose.disconnect();
    process.exitCode = 1;
  });
  const stop = () =>
    server.close(async () => {
      await mongoose.disconnect();
    });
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
