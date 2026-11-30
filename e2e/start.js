import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { startReplica } from "../scripts/replica.js";

const replica = await startReplica();
// The replica is throwaway, so it can safely hold the synthetic demo school.
const env = {
  ...process.env,
  NODE_ENV: "test",
  PORT: "4319",
  MONGODB_URI: replica.getUri("one_step_ahead_demo"),
  CLIENT_ORIGIN: "http://127.0.0.1:5189",
  APP_BASE_URL: "http://127.0.0.1:5189",
  DEMO_SEED_PASSWORD: process.env.E2E_SEED_PASSWORD,
  // The suite signs in many times from one address; keep the limit on, just higher.
  LOGIN_RATE_LIMIT: "500",
  // Browser tests never send real email, whatever the developer's .env holds.
  SMTP_ENABLED: "false",
  SMTP_USER: "",
  SMTP_PASS: "",
  // Run the notification worker often so the bell updates during tests.
  EMAIL_WORKER_INTERVAL_SECONDS: "5",
  // A fake Google client: the Connect button works, but tests never reach
  // Google with the developer's real OAuth client.
  GOOGLE_CLIENT_ID: "e2e-client.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "e2e-not-a-secret",
  GOOGLE_REDIRECT_URI: "http://127.0.0.1:4319/api/v1/google/callback",
  TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  // Browser tests never call a real AI provider.
  GEMINI_API_KEY: "",
  NVIDIA_API_KEY: "",
};
// Seed asynchronously: a blocking spawnSync would stop this process from
// draining the in-process replica's output, which can stall mongod.
const seedCode = await new Promise((resolve) => {
  const seed = spawn(process.execPath, ["server/src/seeds/run.js"], {
    stdio: "inherit",
    windowsHide: true,
    env,
  });
  seed.once("exit", resolve);
  seed.once("error", () => resolve(1));
});
if (seedCode !== 0) {
  await replica.stop();
  throw new Error("E2E seed failed.");
}
// One admin account for the admin journey (same password as the demo school).
const adminCode = await new Promise((resolve) => {
  const add = spawn(
    process.execPath,
    [
      "server/src/jobs/addAccount.js",
      "--role=admin",
      "--name=School Office",
      "--email=admin.office@example.invalid",
      "--password=" + process.env.E2E_SEED_PASSWORD,
    ],
    { stdio: "inherit", windowsHide: true, env },
  );
  add.once("exit", resolve);
  add.once("error", () => resolve(1));
});
if (adminCode !== 0) {
  await replica.stop();
  throw new Error("E2E admin account failed.");
}
const api = spawn(process.execPath, ["server/src/index.js"], {
  stdio: "inherit",
  windowsHide: true,
  env,
});
let closing = false;
async function stop() {
  if (closing) return;
  closing = true;
  api.kill();
  await replica.stop();
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
api.once("exit", async (code) => {
  if (!closing) {
    await stop();
    process.exitCode = code || 1;
  }
});
