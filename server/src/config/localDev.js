// Development-only start-up helpers so `npm start` works on a fresh checkout.
// Nothing here runs when NODE_ENV is "production".
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { User } from "../models/school.js";
import { checkSeedTarget, seedSchool } from "../seeds/school.js";

const rootUrl = new URL("../../../", import.meta.url);
const envPath = fileURLToPath(new URL(".env", rootUrl));
const examplePath = fileURLToPath(new URL(".env.example", rootUrl));
const localDbPath = fileURLToPath(new URL(".local/mongo", rootUrl));

const generated = {
  JWT_ACCESS_SECRET: () => randomBytes(48).toString("hex"),
  JWT_REFRESH_SECRET: () => randomBytes(48).toString("hex"),
  DEMO_SEED_PASSWORD: () => randomBytes(12).toString("base64url"),
  // Encrypts stored Google tokens. Filled only when empty: changing it later
  // makes existing Google connections unreadable (users must reconnect).
  TOKEN_ENCRYPTION_KEY: () => randomBytes(32).toString("base64"),
};

/** Create the root .env from the template, or fill empty generated keys. */
export function ensureLocalEnv() {
  if (process.env.NODE_ENV === "production") return;
  const created = !existsSync(envPath);
  let text = readFileSync(created ? examplePath : envPath, "utf8");
  const filled = [];
  for (const [key, make] of Object.entries(generated)) {
    if (process.env[key]) continue;
    const line = new RegExp("^" + key + "=\\s*$", "m");
    if (line.test(text)) {
      text = text.replace(line, key + "=" + make());
      filled.push(key);
    }
  }
  if (!created && !filled.length) return;
  writeFileSync(envPath, text);
  console.info(
    created
      ? "Created .env with generated secrets. The demo password is DEMO_SEED_PASSWORD in .env."
      : "Filled empty values in .env: " + filled.join(", ") + ".",
  );
}

/** Port of a loopback "osa-dev" replica (the .env.example default), else null. */
function localReplicaPort(uri) {
  try {
    const url = new URL(uri);
    const local =
      ["127.0.0.1", "localhost"].includes(url.hostname) &&
      url.searchParams.get("replicaSet") === "osa-dev";
    return local ? Number(url.port || 27017) : null;
  } catch {
    return null;
  }
}

/**
 * Connect, starting the local development replica set in this process when the
 * default local database is not already running. Returns a stop function.
 */
export async function connectLocal(config, connect) {
  const port = localReplicaPort(config.MONGODB_URI);
  try {
    await connect(config.MONGODB_URI);
    return async () => {};
  } catch (error) {
    if (config.NODE_ENV === "production" || !port) throw error;
  }
  console.info(
    "Starting the local MongoDB database (first start can take a minute)…",
  );
  const { startReplica } = await import("../../../scripts/replica.js");
  const { mkdir } = await import("node:fs/promises");
  await mkdir(localDbPath, { recursive: true });
  const replica = await startReplica({
    name: "osa-dev",
    port,
    dbPath: localDbPath,
  });
  await connect(config.MONGODB_URI);
  return () => replica.stop({ doCleanup: false });
}

/** Load the synthetic demo school once, when the local demo database is empty. */
export async function seedIfEmpty(config) {
  const password = process.env.DEMO_SEED_PASSWORD;
  try {
    checkSeedTarget(config, password);
  } catch {
    return;
  }
  if (await User.exists({})) return;
  await seedSchool(config, password);
  console.info(
    "Loaded the demo school. Sign in as teacher.mira@example.invalid with DEMO_SEED_PASSWORD from .env.",
  );
}
