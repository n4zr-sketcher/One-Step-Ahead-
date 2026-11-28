import { spawn, spawnSync } from "node:child_process";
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
};
const seeded = spawnSync(process.execPath, ["server/src/seeds/run.js"], {
  stdio: "inherit",
  windowsHide: true,
  env,
});
if (seeded.status !== 0) {
  await replica.stop();
  throw new Error("E2E seed failed.");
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
