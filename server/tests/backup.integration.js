// Backup and restore rehearsal on an isolated replica set: seed the synthetic
// school, back it up, lose the database, restore it, then prove the data,
// indexes and sign-in all survived.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import { startReplica } from "../../scripts/replica.js";
import { createApp } from "../src/app.js";
import { connectDatabase } from "../src/config/database.js";
import { parseConfig } from "../src/config/env.js";
import { seedSchool } from "../src/seeds/school.js";
import {
  backupDatabase,
  readBackup,
  restoreDatabase,
} from "../src/utils/backup.js";

const { EJSON } = mongoose.mongo.BSON;

async function snapshot(db) {
  const out = {};
  for (const { name } of await db
    .listCollections({}, { nameOnly: true })
    .toArray()) {
    const docs = await db
      .collection(name)
      .find({}, { sort: { _id: 1 } })
      .toArray();
    out[name] = EJSON.stringify(docs, { relaxed: false });
  }
  return out;
}

test("backup and restore rehearsal on an isolated replica set", async (t) => {
  const replica = await startReplica();
  const folder = await mkdtemp(join(tmpdir(), "osa-backup-"));
  t.after(async () => {
    await mongoose.disconnect();
    await replica.stop();
    await rm(folder, { recursive: true, force: true });
  });
  const dbName = "one_step_ahead_demo";
  const config = parseConfig({
    JWT_ACCESS_SECRET: randomBytes(48).toString("hex"),
    JWT_REFRESH_SECRET: randomBytes(48).toString("hex"),
    NODE_ENV: "test",
    CLIENT_ORIGIN: "http://localhost:5173",
    APP_BASE_URL: "http://localhost:5173",
    MONGODB_URI: replica.getUri(dbName),
    BCRYPT_COST: "10",
  });
  await connectDatabase(config.MONGODB_URI);
  const password = randomBytes(24).toString("hex");
  await seedSchool(config, password);
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const client = mongoose.connection.getClient();
  const db = client.db(dbName);
  const before = await snapshot(db);
  const csrf = { Origin: config.CLIENT_ORIGIN, "X-School-Request": "1" };
  const login = () =>
    request(createApp(config))
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ email: "teacher.mira@example.invalid", password });

  let dir;
  await t.test("backup writes every collection with checksums", async () => {
    ({ dir } = await backupDatabase(client, dbName, folder));
    const { manifest } = await readBackup(dir);
    assert.deepEqual(
      manifest.collections.map((c) => c.name).sort(),
      Object.keys(before).sort(),
    );
    const users = manifest.collections.find((c) => c.name === "users");
    assert.ok(users.count >= 6);
    assert.ok(users.indexes.some((i) => i.unique));
  });

  await t.test(
    "restore refuses a database that already holds data",
    async () => {
      await assert.rejects(restoreDatabase(client, dbName, dir), /not empty/);
    },
  );

  await t.test(
    "after losing the database, restore brings it back intact",
    async () => {
      await db.dropDatabase();
      assert.equal((await login()).status, 401);
      const result = await restoreDatabase(client, dbName, dir);
      assert.equal(result.restored.length, Object.keys(before).length);
      assert.deepEqual(await snapshot(db), before);
      const usersIndexes = await db.collection("users").indexes();
      assert.ok(usersIndexes.some((i) => i.unique && i.key.email));
      await assert.rejects(
        db.collection("users").insertOne({
          email: "teacher.mira@example.invalid",
        }),
        /duplicate key/,
      );
      assert.equal((await login()).status, 200);
    },
  );

  await t.test("replace overwrites a non-empty database", async () => {
    await db.collection("users").deleteMany({});
    await restoreDatabase(client, dbName, dir, { replace: true });
    assert.deepEqual(await snapshot(db), before);
  });

  await t.test(
    "a damaged backup file is rejected before anything changes",
    async () => {
      const file = join(dir, "users.ejson");
      const text = await readFile(file, "utf8");
      await writeFile(
        file,
        text.replace("teacher.mira", "teacher.evil"),
        "utf8",
      );
      await assert.rejects(
        restoreDatabase(client, dbName, dir, { replace: true }),
        /changed or damaged/,
      );
      assert.deepEqual(await snapshot(db), before);
    },
  );
});
