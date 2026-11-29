import { existsSync, globSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";

export async function startReplica({ name = "osa-test", port, dbPath } = {}) {
  let systemBinary = process.env.MONGOMS_SYSTEM_BINARY;
  if (!systemBinary && process.platform === "win32") {
    const root = join(process.env.ProgramFiles, "MongoDB", "Server");
    if (existsSync(root)) {
      const paths = globSync("*/bin/mongod.exe", { cwd: root });
      paths.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      if (paths.length) systemBinary = join(root, paths[0]);
    }
  }
  const replica = await MongoMemoryReplSet.create({
    binary: systemBinary ? { systemBinary } : {},
    instanceOpts: [{ port, dbPath, portGeneration: port === undefined }],
    replSet: {
      name,
      count: 1,
      ip: "127.0.0.1",
      storageEngine: "wiredTiger",
      configSettings: { electionTimeoutMillis: 10000 },
    },
  });
  if (dbPath) return replica; // persistent data (npm run db:dev): never deleted

  // Throwaway test replica: on Windows mongod can still hold its files when
  // the library's own clean-up runs, leaving ~200 MB in %TEMP% per run.
  // Remove the temporary folder ourselves, with retries.
  const tempDirs = replica.servers
    .map((s) => s.instanceInfo?.dbPath)
    .filter(Boolean)
    .map((p) => resolve(p))
    .filter(
      (p) =>
        dirname(p) === resolve(tmpdir()) ||
        basename(dirname(p)).startsWith("mongo-mem-"),
    )
    .map((p) => (basename(p).startsWith("mongo-mem-") ? p : dirname(p)))
    .filter((p) => basename(p).startsWith("mongo-mem-"));
  const stop = replica.stop.bind(replica);
  replica.stop = async (options) => {
    const result = await stop(options);
    for (const dir of tempDirs)
      await rm(dir, {
        recursive: true,
        force: true,
        maxRetries: 30,
        retryDelay: 500,
      }).catch(() => {});
    return result;
  };
  return replica;
}
