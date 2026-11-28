import { existsSync, globSync } from "node:fs";
import { join } from "node:path";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";

export function startReplica({ name = "osa-test", port, dbPath } = {}) {
  let systemBinary = process.env.MONGOMS_SYSTEM_BINARY;
  if (!systemBinary && process.platform === "win32") {
    const root = join(process.env.ProgramFiles, "MongoDB", "Server");
    if (existsSync(root)) {
      const paths = globSync("*/bin/mongod.exe", { cwd: root });
      paths.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      if (paths.length) systemBinary = join(root, paths[0]);
    }
  }
  return MongoMemoryReplSet.create({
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
}
