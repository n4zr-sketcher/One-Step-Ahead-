// `npm run db:restore -- --from <backup folder> --confirm <database> [--replace]`
// Restores a backup into the database in MONGODB_URI. --confirm must repeat
// the target database name, and a database that already holds data is only
// overwritten with --replace. Stop the API and email worker first.
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { restoreDatabase } from "../utils/backup.js";

dotenv.config({ path: new URL("../../../.env", import.meta.url), quiet: true });
const { values } = parseArgs({
  options: {
    from: { type: "string" },
    confirm: { type: "string" },
    replace: { type: "boolean", default: false },
  },
});
const uri = process.env.MONGODB_URI;
const dbName = uri ? new URL(uri).pathname.slice(1) : "";
if (!uri || !dbName || !values.from) {
  console.error(
    "Usage: set MONGODB_URI (with the database name), then\n" +
      "  npm run db:restore -- --from <backup folder> --confirm <database> [--replace]",
  );
  process.exit(1);
}
if (values.confirm !== dbName) {
  console.error(`Refusing to restore: add --confirm ${dbName} to proceed.`);
  process.exit(1);
}
const client = new mongoose.mongo.MongoClient(uri, {
  serverSelectionTimeoutMS: 5000,
});
try {
  await client.connect();
  const result = await restoreDatabase(
    client,
    dbName,
    resolve(process.env.INIT_CWD ?? ".", values.from),
    {
      replace: values.replace,
    },
  );
  const total = result.restored.reduce((n, c) => n + c.count, 0);
  console.info(
    `Restored ${result.restored.length} collections (${total} documents) from the ${result.source} backup of ${result.createdAt} into ${dbName}.`,
  );
} catch (error) {
  console.error("Restore failed: " + error.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
