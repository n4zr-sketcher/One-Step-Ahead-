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
import { User } from "../src/models/school.js";
import { AuditLog } from "../src/models/security.js";
import { addAccount } from "../src/utils/addAccount.js";

test("account administration on an isolated replica set", async (t) => {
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
    LOGIN_RATE_LIMIT: "500",
  });
  await connectDatabase(config.MONGODB_URI);
  const password = randomBytes(24).toString("hex");
  await seedSchool(config, password);
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const resets = [];
  const email = {
    available: true,
    state: () => "ready",
    sendPasswordReset: async (args) => resets.push(args),
  };
  const app = createApp(config, { email });
  const csrf = { Origin: config.CLIENT_ORIGIN, "X-School-Request": "1" };
  const admin = await addAccount({
    role: "admin",
    name: "School Office",
    email: "office@example.invalid",
    bcryptCost: 10,
  });
  async function signIn(address, secret) {
    const agent = request.agent(app);
    const res = await agent
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ email: address, password: secret });
    assert.equal(res.status, 200, address);
    return agent;
  }
  const office = await signIn("office@example.invalid", admin.password);
  const teacher = await signIn("teacher.mira@example.invalid", password);

  await t.test(
    "admins see only their session, profile and admin pages",
    async () => {
      assert.equal(
        (await office.get("/api/v1/auth/me")).body.user.role,
        "admin",
      );
      assert.equal((await office.get("/api/v1/profile")).status, 200);
      const renamed = await office
        .patch("/api/v1/profile")
        .set(csrf)
        .send({ name: "Front Office" });
      assert.equal(renamed.status, 200);
      for (const path of [
        "/api/v1/dashboard",
        "/api/v1/homework",
        "/api/v1/sessions?from=2026-11-01&to=2026-11-30",
        "/api/v1/notifications",
        "/api/v1/announcements",
        "/api/v1/results",
        "/api/v1/children",
        "/api/v1/ai/status",
        "/api/v1/integrations/google/status",
      ])
        assert.equal((await office.get(path)).status, 403, path);
    },
  );

  await t.test("only admins reach the admin pages", async () => {
    assert.equal(
      (await request(app).get("/api/v1/admin/accounts")).status,
      401,
    );
    assert.equal((await teacher.get("/api/v1/admin/accounts")).status, 403);
    assert.equal((await teacher.get("/api/v1/admin/options")).status, 403);
    const res = await teacher.post("/api/v1/admin/accounts").set(csrf).send({
      role: "student",
      name: "X",
      email: "x@example.com",
      className: "8A",
    });
    assert.equal(res.status, 403);
  });

  await t.test("list, search and filter people", async () => {
    const all = (await office.get("/api/v1/admin/accounts")).body.accounts;
    assert.equal(all.length, 9);
    const mira = all.find((a) => a.email === "teacher.mira@example.invalid");
    assert.equal(mira.links, "8A: MAT, SCI");
    const kavi = all.find((a) => a.email === "parent.kavi@example.invalid");
    assert.equal(kavi.links, "Anu Shah, Ila Sen");
    assert.equal(
      all.find((a) => a.email === "student.anu@example.invalid").links,
      "8A",
    );
    assert.ok(all.every((a) => !("passwordHash" in a)));
    const found = (await office.get("/api/v1/admin/accounts?search=anu")).body
      .accounts;
    assert.deepEqual(
      found.map((a) => a.email),
      ["student.anu@example.invalid"],
    );
    const parents = (await office.get("/api/v1/admin/accounts?role=parent"))
      .body.accounts;
    assert.equal(parents.length, 2);
    assert.equal(
      (await office.get("/api/v1/admin/accounts?role=owner")).status,
      422,
    );
    const regex = await office.get("/api/v1/admin/accounts?search=.*");
    assert.equal(regex.body.accounts.length, 0);
  });

  await t.test("form options list classes, subjects and students", async () => {
    const { options } = (await office.get("/api/v1/admin/options")).body;
    assert.deepEqual(
      options.classes.map((c) => c.label),
      ["8A", "8B"],
    );
    assert.deepEqual(
      options.subjects.map((s) => s.code),
      ["MAT", "SCI", "SST", "ENG", "TAM"],
    );
    assert.equal(options.students.length, 4);
  });

  let newStudent;
  await t.test("add a teacher, a student and their parent", async () => {
    const t1 = await office
      .post("/api/v1/admin/accounts")
      .set(csrf)
      .send({
        role: "teacher",
        name: "New Teacher",
        email: "new.teacher@example.com",
        className: "8B",
        subjectCodes: ["MAT"],
      });
    assert.equal(t1.status, 201);
    assert.equal(t1.body.account.links, "8B: MAT");
    const s1 = await office.post("/api/v1/admin/accounts").set(csrf).send({
      role: "student",
      name: "New Student",
      email: "New.Student@Example.com",
      className: "8b",
    });
    assert.equal(s1.status, 201);
    newStudent = s1.body.account;
    assert.equal(newStudent.email, "new.student@example.com");
    const p1 = await office
      .post("/api/v1/admin/accounts")
      .set(csrf)
      .send({
        role: "parent",
        name: "New Parent",
        email: "new.parent@example.com",
        childEmails: ["new.student@example.com"],
      });
    assert.equal(p1.status, 201);
    assert.equal(p1.body.account.links, "New Student");
    const parent = await signIn(
      "new.parent@example.com",
      p1.body.temporaryPassword,
    );
    const kids = (await parent.get("/api/v1/children")).body.children;
    assert.deepEqual(
      kids.map((k) => k.name),
      ["New Student"],
    );
    await signIn("new.teacher@example.com", t1.body.temporaryPassword);
    const audits = await AuditLog.countDocuments({
      operation: "admin.account_created",
    });
    assert.equal(audits, 3);
  });

  await t.test("bad requests are refused", async () => {
    const post = (body, headers = csrf) =>
      office.post("/api/v1/admin/accounts").set(headers).send(body);
    const base = { name: "Y", email: "y@example.com" };
    assert.equal(
      (
        await post({
          ...base,
          role: "student",
          email: "new.student@example.com",
          className: "8A",
        })
      ).status,
      409,
    );
    const noClass = await post({ ...base, role: "student", className: "9Z" });
    assert.equal(noClass.status, 422);
    assert.match(noClass.body.message, /does not exist/);
    assert.equal((await post({ ...base, role: "admin" })).status, 422);
    assert.equal(
      (
        await post({
          ...base,
          role: "teacher",
          className: "8A",
          subjectCodes: ["ART"],
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await post({
          ...base,
          role: "parent",
          childEmails: ["nobody@example.com"],
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await post(
          { ...base, role: "student", className: "8A" },
          { Origin: config.CLIENT_ORIGIN },
        )
      ).status,
      403,
    );
    assert.equal(await User.exists({ email: "y@example.com" }), null);
  });

  await t.test(
    "a temporary password replaces the old one and signs the person out",
    async () => {
      const anu = await User.findOne({ email: "student.anu@example.invalid" });
      const before = await signIn("student.anu@example.invalid", password);
      const res = await office
        .post(`/api/v1/admin/accounts/${anu._id}/password`)
        .set(csrf)
        .send({ mode: "temporary" });
      assert.equal(res.status, 200);
      assert.equal(res.body.temporaryPassword.length, 16);
      assert.equal((await before.get("/api/v1/auth/me")).status, 401);
      const old = await request(app)
        .post("/api/v1/auth/login")
        .set(csrf)
        .send({ email: "student.anu@example.invalid", password });
      assert.equal(old.status, 401);
      await signIn("student.anu@example.invalid", res.body.temporaryPassword);
    },
  );

  await t.test("a reset email can be sent instead", async () => {
    const res = await office
      .post(`/api/v1/admin/accounts/${newStudent.id}/password`)
      .set(csrf)
      .send({ mode: "email" });
    assert.deepEqual(res.body, { sent: true });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(resets.at(-1).to, "new.student@example.com");
    assert.match(resets.at(-1).link, /\/reset-password#/);
  });

  await t.test(
    "admin passwords and unknown people can't be reset",
    async () => {
      const reset = (id, body = { mode: "temporary" }) =>
        office
          .post(`/api/v1/admin/accounts/${id}/password`)
          .set(csrf)
          .send(body);
      assert.equal((await reset(admin.user._id)).status, 403);
      assert.equal((await reset("not-an-id")).status, 404);
      assert.equal((await reset(new mongoose.Types.ObjectId())).status, 404);
      assert.equal((await reset(newStudent.id, { mode: "show" })).status, 422);
      const teacherReset = await teacher
        .post(`/api/v1/admin/accounts/${newStudent.id}/password`)
        .set(csrf)
        .send({ mode: "temporary" });
      assert.equal(teacherReset.status, 403);
      assert.equal(
        await AuditLog.countDocuments({ operation: "admin.password_reset" }),
        2,
      );
    },
  );
});
