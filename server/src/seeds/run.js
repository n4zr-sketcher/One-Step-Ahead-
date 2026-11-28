import mongoose from "mongoose";
import { loadConfig } from "../config/env.js";
import { connectDatabase } from "../config/database.js";
import { checkSeedTarget, seedSchool } from "./school.js";

try {
  const config = loadConfig();
  const password = process.env.DEMO_SEED_PASSWORD;
  checkSeedTarget(config, password);
  await connectDatabase(config.MONGODB_URI);
  await seedSchool(config, password);
  console.info("Synthetic school seed complete.");
} catch (error) {
  const safe = [
    "Invalid configuration:",
    "Seed requires",
    "Set DEMO_SEED_PASSWORD",
  ];
  console.error(
    safe.some((prefix) => error.message.startsWith(prefix))
      ? error.message
      : "Seed failed. Check the demo database, replica set and existing records.",
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
