import { spawn } from "node:child_process";
import { startReplica } from "../scripts/replica.js";

const replica = await startReplica();
const api = spawn(process.execPath, ["server/src/index.js"], {
  stdio: "inherit",
  windowsHide: true,
  env: {
    ...process.env,
    NODE_ENV: "test",
    PORT: "4319",
    MONGODB_URI: replica.getUri("one_step_ahead_test"),
    CLIENT_ORIGIN: "http://127.0.0.1:5189",
    APP_BASE_URL: "http://127.0.0.1:5189",
  },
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
