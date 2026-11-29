// Standalone email worker: `npm run email:worker` (set EMAIL_WORKER=false on the API).
import mongoose from "mongoose";
import { loadConfig } from "../config/env.js";
import { connectDatabase } from "../config/database.js";
import { mailSettings } from "../adapters/mailTransport.js";
import { createEmailService } from "../services/email.js";
import { googleService } from "../services/google.js";
import { describeEmail, startEmailWorker } from "./emailWorker.js";

const config = loadConfig();
await connectDatabase(config.MONGODB_URI);
const google = googleService(config);
const email = createEmailService(config, { jobHooks: [google.enqueueForJob] });
console.info(describeEmail(email, mailSettings(config).missing));
const worker = startEmailWorker(email, config, console, google);
const keepAlive = setInterval(() => {}, 1 << 30);
const stop = async () => {
  clearInterval(keepAlive);
  await worker.stop();
  await mongoose.disconnect();
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
