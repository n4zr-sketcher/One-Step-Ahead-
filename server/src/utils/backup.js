// Logical backup and restore for the school database, using only the MongoDB
// driver that Mongoose already ships (no mongodump needed).
//
// A backup is a folder holding one Extended JSON (canonical, type-preserving)
// file per collection plus manifest.json with document counts, index
// definitions and a SHA-256 per file. Documents from all collections are read
// in one snapshot session, so the copy is consistent while the app runs.
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import mongoose from "mongoose";

const { EJSON } = mongoose.mongo.BSON;
const FORMAT = 1;
const BATCH = 500;

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const stamp = (date) => date.toISOString().replace(/[:.]/g, "-");

/** Back up every collection of `dbName` into a new folder under `outRoot`.
 *  Returns the folder path and the manifest. */
export async function backupDatabase(
  client,
  dbName,
  outRoot,
  now = new Date(),
) {
  const db = client.db(dbName);
  const dir = join(outRoot, dbName + "-" + stamp(now));
  await mkdir(dir, { recursive: true });
  const session = client.startSession({ snapshot: true });
  const manifest = {
    format: FORMAT,
    database: dbName,
    createdAt: now.toISOString(),
    collections: [],
  };
  try {
    const infos = await db
      .listCollections({ type: "collection" }, { nameOnly: true })
      .toArray();
    const names = infos
      .map((c) => c.name)
      .filter((n) => !n.startsWith("system."))
      .sort();
    for (const name of names) {
      const collection = db.collection(name);
      const lines = [];
      for await (const doc of collection.find(
        {},
        { session, sort: { _id: 1 } },
      ))
        lines.push(EJSON.stringify(doc, { relaxed: false }));
      const text = lines.length ? lines.join("\n") + "\n" : "";
      const file = name + ".ejson";
      await writeFile(join(dir, file), text, "utf8");
      const indexes = (await collection.indexes())
        .filter((i) => i.name !== "_id_")
        .map(({ v: _v, ns: _ns, ...index }) => index);
      manifest.collections.push({
        name,
        file,
        count: lines.length,
        sha256: sha256(text),
        indexes,
      });
    }
  } finally {
    await session.endSession();
  }
  await writeFile(
    join(dir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    "utf8",
  );
  return { dir, manifest };
}

/** Read a backup folder and check every file against the manifest. */
export async function readBackup(dir) {
  const manifest = JSON.parse(
    await readFile(join(dir, "manifest.json"), "utf8"),
  );
  if (manifest.format !== FORMAT)
    throw new Error("Unsupported backup format: " + manifest.format);
  const files = new Set(await readdir(dir));
  const collections = [];
  for (const entry of manifest.collections) {
    if (!files.has(entry.file))
      throw new Error("Backup file missing: " + entry.file);
    const text = await readFile(join(dir, entry.file), "utf8");
    if (sha256(text) !== entry.sha256)
      throw new Error("Backup file changed or damaged: " + entry.file);
    const docs = text
      .split("\n")
      .filter(Boolean)
      .map((line) => EJSON.parse(line, { relaxed: false }));
    if (docs.length !== entry.count)
      throw new Error("Backup count mismatch: " + entry.file);
    collections.push({ ...entry, docs });
  }
  return { manifest, collections };
}

/** Restore a verified backup into `dbName`. Refuses a database that already
 *  holds data unless `replace` is set, in which case each backed-up
 *  collection is dropped and rebuilt. Returns per-collection counts. */
export async function restoreDatabase(
  client,
  dbName,
  dir,
  { replace = false } = {},
) {
  const { manifest, collections } = await readBackup(dir);
  const db = client.db(dbName);
  const existing = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter((n) => !n.startsWith("system."));
  if (existing.length && !replace)
    throw new Error(
      "Target database " +
        dbName +
        " is not empty. Pass --replace to overwrite it.",
    );
  const restored = [];
  for (const { name, docs, indexes } of collections) {
    if (existing.includes(name)) await db.collection(name).drop();
    const collection = await db.createCollection(name);
    for (let i = 0; i < docs.length; i += BATCH)
      await collection.insertMany(docs.slice(i, i + BATCH), { ordered: true });
    if (indexes.length) await collection.createIndexes(indexes);
    const count = await collection.countDocuments();
    if (count !== docs.length)
      throw new Error("Restore count mismatch in " + name);
    restored.push({ name, count });
  }
  return { source: manifest.database, createdAt: manifest.createdAt, restored };
}
