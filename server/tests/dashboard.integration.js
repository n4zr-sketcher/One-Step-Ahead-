import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import { startReplica } from "../../scripts/replica.js";
import { createApp } from "../src/app.js";
import { connectDatabase } from "../src/config/database.js";
import { parseConfig } from "../src/config/env.js";
import { seedSchool } from "../src/seeds/school.js";
import { Teacher, User } from "../src/models/school.js";

test("role dashboards and subject catalogue on an isolated replica set", async (t) => {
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
    BCRYPT_COST: "10",
  });
  await connectDatabase(config.MONGODB_URI);
  const password = randomBytes(24).toString("hex");
  await seedSchool(config, password);
  const app = createApp(config);
  const csrf = { Origin: config.CLIENT_ORIGIN, "X-School-Request": "1" };

  const jars = {};
  async function as(alias) {
    if (!jars[alias]) {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .set(csrf)
        .send({ email: alias + "@example.invalid", password });
      assert.equal(res.status, 200, "login " + alias);
      jars[alias] = res.headers["set-cookie"]
        .map((line) => line.split(";")[0])
        .join("; ");
    }
    return jars[alias];
  }
  async function overview(alias) {
    const res = await request(app)
      .get("/api/v1/dashboard")
      .set("Cookie", await as(alias));
    assert.equal(res.status, 200);
    return res.body.dashboard;
  }
  function assertNoSecrets(body) {
    const text = JSON.stringify(body);
    assert.doesNotMatch(text, /@|passwordHash|tokenHash/);
  }
  const codes = (list) => list.map((s) => s.code);
  const teacherOf = (list, code) => list.find((s) => s.code === code).teacher;

  await t.test("requires authentication", async () => {
    for (const path of ["/api/v1/dashboard", "/api/v1/subjects"]) {
      const res = await request(app).get(path);
      assert.equal(res.status, 401, path);
    }
  });

  await t.test("rejects query parameters", async () => {
    const res = await request(app)
      .get("/api/v1/dashboard?role=teacher")
      .set("Cookie", await as("student.anu"));
    assert.equal(res.status, 422);
  });

  await t.test(
    "subject catalogue lists exactly the five subjects",
    async () => {
      const res = await request(app)
        .get("/api/v1/subjects")
        .set("Cookie", await as("parent.leela"));
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.subjects, [
        { code: "MAT", name: "Mathematics" },
        { code: "SCI", name: "Science" },
        { code: "SST", name: "Social Science" },
        { code: "ENG", name: "English" },
        { code: "TAM", name: "Tamil" },
      ]);
    },
  );

  await t.test("teacher sees only assigned class and counts", async () => {
    const mira = await overview("teacher.mira");
    assert.equal(mira.role, "teacher");
    assert.equal(mira.classes.length, 1);
    assert.equal(mira.classes[0].section, "A");
    assert.equal(mira.classes[0].studentCount, 2);
    assert.deepEqual(codes(mira.classes[0].subjects), ["MAT", "SCI"]);
    assert.deepEqual(mira.totals, {
      classes: 1,
      subjects: 2,
      assignments: 2,
      students: 2,
    });
    assertNoSecrets(mira);
    assert.doesNotMatch(JSON.stringify(mira), /Anu|Dev Roy|Ila|Tej/);

    const ravi = await overview("teacher.ravi");
    assert.equal(ravi.classes[0].section, "B");
    assert.deepEqual(codes(ravi.classes[0].subjects), ["SST", "ENG", "TAM"]);
    assert.equal(ravi.totals.students, 2);
  });

  await t.test("student sees own class and subject teachers only", async () => {
    const anu = await overview("student.anu");
    assert.equal(anu.role, "student");
    assert.equal(anu.student.name, "Anu Shah");
    assert.equal(anu.student.schoolClass.section, "A");
    assert.deepEqual(codes(anu.student.subjects), [
      "MAT",
      "SCI",
      "SST",
      "ENG",
      "TAM",
    ]);
    assert.equal(teacherOf(anu.student.subjects, "MAT"), "Mira Shah");
    assert.equal(teacherOf(anu.student.subjects, "SST"), null);
    assert.equal(anu.classes, undefined);
    assert.equal(anu.children, undefined);
    assertNoSecrets(anu);
    assert.doesNotMatch(JSON.stringify(anu), /Dev Roy|Ravi Das|Ila|Tej/);
  });

  await t.test("parent sees only verified linked children", async () => {
    const kavi = await overview("parent.kavi");
    assert.equal(kavi.role, "parent");
    assert.deepEqual(
      kavi.children.map((c) => c.name),
      ["Anu Shah", "Ila Sen"],
    );
    const ila = kavi.children.find((c) => c.name === "Ila Sen");
    assert.equal(ila.schoolClass.section, "B");
    assert.equal(teacherOf(ila.subjects, "ENG"), "Ravi Das");
    assert.equal(teacherOf(ila.subjects, "MAT"), null);
    assertNoSecrets(kavi);
    assert.doesNotMatch(JSON.stringify(kavi), /Dev Roy|Tej/);

    const leela = await overview("parent.leela");
    assert.deepEqual(
      leela.children.map((c) => c.name),
      ["Tej Das"],
    );
  });

  await t.test(
    "inactive students are excluded from teacher counts",
    async () => {
      await User.updateOne(
        { email: "student.dev@example.invalid" },
        { active: false },
      );
      try {
        const mira = await overview("teacher.mira");
        assert.equal(mira.classes[0].studentCount, 1);
        assert.equal(mira.totals.students, 1);
      } finally {
        await User.updateOne(
          { email: "student.dev@example.invalid" },
          { active: true },
        );
      }
    },
  );

  await t.test(
    "teacher without assignments gets an empty overview",
    async () => {
      const user = await User.findOne({
        email: "teacher.ravi@example.invalid",
      });
      const original = (await Teacher.findOne({ userId: user._id }).lean())
        .assignments;
      await Teacher.updateOne({ userId: user._id }, { assignments: [] });
      try {
        const ravi = await overview("teacher.ravi");
        assert.deepEqual(ravi.classes, []);
        assert.deepEqual(ravi.totals, {
          classes: 0,
          subjects: 0,
          assignments: 0,
          students: 0,
        });
        const ila = (await overview("parent.kavi")).children[1];
        assert.equal(teacherOf(ila.subjects, "ENG"), null);
      } finally {
        await Teacher.updateOne(
          { userId: user._id },
          { assignments: original },
        );
      }
    },
  );
});
