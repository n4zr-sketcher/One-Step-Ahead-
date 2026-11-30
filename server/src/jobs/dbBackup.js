// `npm run db:backup [-- --out <folder>]`: consistent logical backup of the
// database in MONGODB_URI (from the environment or the root .env).
// Backups contain password hashes and school records: keep them off Git and
// in encrypted storage with restricted access.
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { backupDatabase } from "../utils/backup.js";

dotenv.config({ path: new URL("../../../.env", import.meta.url), quiet: true });
const { values } = parseArgs({
  options: { out: { type: "string", default: "backups" } },
});
const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("Set MONGODB_URI to the database to back up.");
  process.exit(1);
}
const dbName = new URL(uri).pathname.slice(1);
if (!dbName) {
  console.error(
    "MONGODB_URI must name the database, e.g. …/one_step_ahead_demo",
  );
  process.exit(1);
}
const client = new mongoose.mongo.MongoClient(uri, {
  serverSelectionTimeoutMS: 5000,
});
try {
  await client.connect();
  const { dir, manifest } = await backupDatabase(
    client,
    dbName,
    resolve(process.env.INIT_CWD ?? ".", values.out),
  );
  const total = manifest.collections.reduce((n, c) => n + c.count, 0);
  console.info(
    `Backed up ${manifest.collections.length} collections (${total} documents) to ${dir}`,
  );
} catch (error) {
  console.error("Backup failed: " + error.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
