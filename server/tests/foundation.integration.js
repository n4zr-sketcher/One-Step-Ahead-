import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { test } from "node:test";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";
import { startReplica } from "../../scripts/replica.js";
import { createApp } from "../src/app.js";
import { connectDatabase } from "../src/config/database.js";
import { parseConfig } from "../src/config/env.js";
import {
  Parent,
  SchoolClass,
  Student,
  Subject,
  Teacher,
  User,
  schoolModels,
  subjects,
} from "../src/models/school.js";
import { seedSchool } from "../src/seeds/school.js";

test("foundation on an isolated MongoDB replica set", async (t) => {
  const replica = await startReplica();
  t.after(async () => {
    await mongoose.disconnect();
    await replica.stop();
  });
  const config = parseConfig({
    JWT_ACCESS_SECRET: randomBytes(48).toString("hex"),
    JWT_REFRESH_SECRET: randomBytes(48).toString("hex"),
    NODE_ENV: "test",
    CLIENT_ORIGIN: "http://localhost:5173",
    APP_BASE_URL: "http://localhost:5173",
    MONGODB_URI: replica.getUri("one_step_ahead_demo"),
  });
  const app = createApp(config);
  await t.test(
    "health stays live while readiness reports 503 without a database",
    async () => {
      await request(app).get("/api/v1/health").expect(200, { status: "ok" });
      await request(app)
        .get("/api/v1/ready")
        .expect(503, { status: "unavailable" });
    },
  );
  await connectDatabase(config.MONGODB_URI);
  await t.test(
    "ready reaches the writable primary and only the configured origin gets CORS access",
    async () => {
      await request(app)
        .get("/api/v1/ready")
        .set("Origin", config.CLIENT_ORIGIN)
        .expect("Access-Control-Allow-Origin", config.CLIENT_ORIGIN)
        .expect(200, { status: "ready" });
      const response = await request(app)
        .get("/api/v1/ready")
        .set("Origin", "https://unrelated.invalid");
      assert.equal(response.headers["access-control-allow-origin"], undefined);
      await request(app).get("/api/v1/users").expect(404);
    },
  );
  const password = randomBytes(24).toString("hex");
  await seedSchool(config, password);
  await t.test(
    "repeat seed preserves every record, relationship and password hash",
    async () => {
      const snapshot = () =>
        Promise.all(
          schoolModels.map((model) =>
            model.find().select("+passwordHash").sort("_id").lean(),
          ),
        );
      const first = await snapshot();
      // Pass only plain settings back as environment variables; parsed
      // structures such as GRADE_SCALE aren't text and would not round-trip.
      const plain = Object.fromEntries(
        Object.entries(config).filter(([, v]) => typeof v !== "object"),
      );
      await promisify(execFile)(process.execPath, ["server/src/seeds/run.js"], {
        env: { ...process.env, ...plain, DEMO_SEED_PASSWORD: password },
      });
      assert.deepEqual(await snapshot(), first);
      assert.deepEqual(
        first.map((records) => records.length),
        [8, 5, 2, 4, 2, 2],
      );
      assert.deepEqual(
        Object.fromEntries(first[1].map((s) => [s.code, s.name])),
        subjects,
      );
      assert.equal(
        await bcrypt.compare(password, first[0][0].passwordHash),
        true,
      );
      assert.equal((await User.findOne().lean()).passwordHash, undefined);
    },
  );
  await t.test(
    "synthetic teachers have separate scopes and parents have verified distinct links",
    async () => {
      const classes = await SchoolClass.find().sort("section");
      const byAlias = (alias) =>
        User.findOne({ email: alias + "@example.invalid" });
      const profile = async (model, alias) =>
        model.findOne({ userId: (await byAlias(alias))._id });
      const mira = await profile(Teacher, "teacher.mira");
      const ravi = await profile(Teacher, "teacher.ravi");
      assert.ok(
        mira.assignments.every((a) => a.classId.equals(classes[0]._id)),
      );
      assert.ok(
        ravi.assignments.every((a) => a.classId.equals(classes[1]._id)),
      );
      assert.deepEqual(
        mira.assignments.map((a) => a.subjectCode),
        ["MAT", "SCI"],
      );
      assert.deepEqual(
        ravi.assignments.map((a) => a.subjectCode),
        ["SST", "ENG", "TAM"],
      );
      const kavi = await profile(Parent, "parent.kavi");
      const leela = await profile(Parent, "parent.leela");
      const childIds = async (aliases) =>
        Promise.all(
          aliases.map(async (alias) =>
            String((await profile(Student, "student." + alias))._id),
          ),
        );
      assert.deepEqual(
        kavi.linkedStudentIds.map(String),
        await childIds(["anu", "ila"]),
      );
      assert.deepEqual(
        leela.linkedStudentIds.map(String),
        await childIds(["tej"]),
      );
      assert.equal(await Subject.countDocuments(), 5);
    },
  );
});
