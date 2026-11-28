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

test("authentication and authorization on an isolated replica set", async (t) => {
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
  await connectDatabase(config.MONGODB_URI);
  const password = randomBytes(24).toString("hex");
  await seedSchool(config, password);
  const app = createApp(config);

  function cookies(response) {
    const header = response.headers["set-cookie"] || [];
    const jar = {};
    for (const line of header) {
      const [pair] = line.split(";");
      const [name, value] = pair.split("=");
      jar[name.trim()] = value;
    }
    return jar;
  }
  function cookieString(jar) {
    return Object.entries(jar)
      .map(([k, v]) => k + "=" + v)
      .join("; ");
  }
  const origin = config.CLIENT_ORIGIN;
  const csrf = { Origin: origin, "X-School-Request": "1" };

  await t.test("rejects login with wrong password", async () => {
    const res = await request(app).post("/api/v1/auth/login").set(csrf).send({
      email: "teacher.mira@example.invalid",
      password: "wrongpassword1234",
    });
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, { error: "unauthenticated" });
  });

  await t.test("rejects login with invalid email format", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ email: "not-an-email", password });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: "invalid_input" });
  });

  await t.test("rejects login without CSRF headers", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", "https://evil.example")
      .set("X-School-Request", "1")
      .send({ email: "teacher.mira@example.invalid", password });
    assert.equal(res.status, 403);
  });

  await t.test("rejects login without X-School-Request header", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({ email: "teacher.mira@example.invalid", password });
    assert.equal(res.status, 403);
  });

  let teacherCookies = {};
  await t.test("teacher can login with correct credentials", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ email: "teacher.mira@example.invalid", password });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, "teacher");
    assert.equal(res.body.user.name, "Mira Shah");
    assert.ok(!res.body.user.passwordHash);
    teacherCookies = cookies(res);
    assert.ok(teacherCookies.osa_access, "access cookie set");
    assert.ok(teacherCookies.osa_refresh, "refresh cookie set");
  });

  await t.test("GET /auth/me returns the authenticated teacher", async () => {
    const res = await request(app)
      .get("/api/v1/auth/me")
      .set("Cookie", cookieString(teacherCookies));
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, "teacher");
    assert.equal(res.body.user.email, "teacher.mira@example.invalid");
  });

  await t.test("GET /auth/me rejects without cookies", async () => {
    const res = await request(app).get("/api/v1/auth/me");
    assert.equal(res.status, 401);
  });

  await t.test("GET /auth/me rejects with forged access token", async () => {
    const res = await request(app)
      .get("/api/v1/auth/me")
      .set("Cookie", "osa_access=forged.token.value");
    assert.equal(res.status, 401);
  });

  await t.test("refresh token rotation works", async () => {
    const res = await request(app)
      .post("/api/v1/auth/refresh")
      .set(csrf)
      .set("Cookie", cookieString(teacherCookies));
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, "teacher");
    const newCookies = cookies(res);
    assert.ok(newCookies.osa_access);
    assert.ok(newCookies.osa_refresh);
    assert.notEqual(newCookies.osa_refresh, teacherCookies.osa_refresh);
    // Old refresh token should now be invalid (replay detection)
    const replay = await request(app)
      .post("/api/v1/auth/refresh")
      .set(csrf)
      .set("Cookie", cookieString(teacherCookies));
    assert.equal(
      replay.status,
      401,
      "old refresh token rejected (replay detection)",
    );
    // Even the new token should be revoked (family revoked on replay)
    const revoked = await request(app)
      .post("/api/v1/auth/refresh")
      .set(csrf)
      .set("Cookie", cookieString(newCookies));
    assert.equal(
      revoked.status,
      401,
      "entire session family revoked after replay",
    );
  });

  let studentCookies = {};
  await t.test("student can login", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ email: "student.anu@example.invalid", password });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, "student");
    studentCookies = cookies(res);
  });

  let parentCookies = {};
  await t.test("parent can login", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ email: "parent.kavi@example.invalid", password });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, "parent");
    parentCookies = cookies(res);
  });

  await t.test("GET /profile returns role-scoped data", async () => {
    // Re-login teacher (session was revoked in replay test)
    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ email: "teacher.mira@example.invalid", password });
    teacherCookies = cookies(loginRes);

    const teacher = await request(app)
      .get("/api/v1/profile")
      .set("Cookie", cookieString(teacherCookies));
    assert.equal(teacher.status, 200);
    assert.ok(Array.isArray(teacher.body.profile.assignments));
    assert.equal(teacher.body.profile.assignments.length, 2);

    const student = await request(app)
      .get("/api/v1/profile")
      .set("Cookie", cookieString(studentCookies));
    assert.equal(student.status, 200);
    assert.ok(student.body.profile.enrollment);

    const parent = await request(app)
      .get("/api/v1/profile")
      .set("Cookie", cookieString(parentCookies));
    assert.equal(parent.status, 200);
    assert.ok(Array.isArray(parent.body.profile.children));
    assert.equal(parent.body.profile.children.length, 2);
  });

  await t.test(
    "PATCH /profile allows name change and rejects role change",
    async () => {
      const updated = await request(app)
        .patch("/api/v1/profile")
        .set(csrf)
        .set("Cookie", cookieString(studentCookies))
        .send({ name: "Anu Shah Updated" });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.profile.name, "Anu Shah Updated");

      // Reject extra fields (strict object)
      const rejected = await request(app)
        .patch("/api/v1/profile")
        .set(csrf)
        .set("Cookie", cookieString(studentCookies))
        .send({ role: "teacher" });
      assert.equal(rejected.status, 422);
    },
  );

  await t.test("GET /children is parent-only", async () => {
    const parentRes = await request(app)
      .get("/api/v1/children")
      .set("Cookie", cookieString(parentCookies));
    assert.equal(parentRes.status, 200);
    assert.equal(parentRes.body.children.length, 2);

    const teacherRes = await request(app)
      .get("/api/v1/children")
      .set("Cookie", cookieString(teacherCookies));
    assert.equal(teacherRes.status, 403);

    const studentRes = await request(app)
      .get("/api/v1/children")
      .set("Cookie", cookieString(studentCookies));
    assert.equal(studentRes.status, 403);
  });

  await t.test(
    "forgot-password returns 503 when SMTP not configured",
    async () => {
      const res = await request(app)
        .post("/api/v1/auth/forgot-password")
        .set(csrf)
        .send({ email: "teacher.mira@example.invalid" });
      assert.equal(res.status, 503);
    },
  );

  await t.test("reset-password rejects invalid token", async () => {
    const res = await request(app)
      .post("/api/v1/auth/reset-password")
      .set(csrf)
      .send({ token: "A".repeat(43), password: "newpassword12345" });
    assert.equal(res.status, 400);
  });

  await t.test("logout clears cookies and revokes session", async () => {
    const res = await request(app)
      .post("/api/v1/auth/logout")
      .set(csrf)
      .set("Cookie", cookieString(teacherCookies));
    assert.equal(res.status, 204);
    // Try using old access token
    const me = await request(app)
      .get("/api/v1/auth/me")
      .set("Cookie", cookieString(teacherCookies));
    assert.equal(me.status, 401, "access token invalid after logout");
  });

  await t.test("rejects query parameters on API routes", async () => {
    const res = await request(app)
      .get("/api/v1/auth/me?admin=true")
      .set("Cookie", cookieString(studentCookies));
    assert.equal(res.status, 422);
  });

  await t.test("sign-in attempts are rate limited", async () => {
    assert.equal(config.LOGIN_RATE_LIMIT, 20, "default limit");
    const strict = createApp({ ...config, LOGIN_RATE_LIMIT: 2 });
    const attempt = () =>
      request(strict).post("/api/v1/auth/login").set(csrf).send({
        email: "teacher.mira@example.invalid",
        password: "wrong-pass-123",
      });
    assert.equal((await attempt()).status, 401);
    assert.equal((await attempt()).status, 401);
    const blocked = await attempt();
    assert.equal(blocked.status, 429);
    assert.deepEqual(blocked.body, { error: "too_many_requests" });
  });
});
