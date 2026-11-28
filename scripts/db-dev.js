import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { startReplica } from "./replica.js";

const dbPath = resolve(".local", "mongo");
await mkdir(dbPath, { recursive: true });
const replica = await startReplica({ name: "osa-dev", port: 27018, dbPath });
console.info(
  "Local development replica ready on port 27018. Press Ctrl+C to stop.",
);
const stop = () => replica.stop({ doCleanup: false });
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
