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
import { SchoolClass, Teacher, User } from "../src/models/school.js";
import { ClassSession, ScheduleLock } from "../src/models/schedule.js";
import { OutboxJob } from "../src/models/outbox.js";
import { AuditLog } from "../src/models/security.js";
import { addDays, zoneParts } from "../src/utils/schoolTime.js";

test("classes and sessions on an isolated replica set", async (t) => {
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
  await Promise.all(
    [ClassSession, ScheduleLock, OutboxJob, AuditLog].map((m) => m.init()),
  );
  const app = createApp(config);
  const csrf = { Origin: config.CLIENT_ORIGIN, "X-School-Request": "1" };
  const classA = String((await SchoolClass.findOne({ section: "A" }))._id);
  const classB = String((await SchoolClass.findOne({ section: "B" }))._id);
  const today = zoneParts(new Date(), config.SCHOOL_TIMEZONE).date;
  const day = (n) => addDays(today, n);

  const jars = {};
  async function cookie(alias) {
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
  const post = async (alias, path, body) =>
    request(app)
      .post("/api/v1" + path)
      .set(csrf)
      .set("Cookie", await cookie(alias))
      .send(body);
  const patch = async (alias, path, body) =>
    request(app)
      .patch("/api/v1" + path)
      .set(csrf)
      .set("Cookie", await cookie(alias))
      .send(body);
  const get = async (alias, path) =>
    request(app)
      .get("/api/v1" + path)
      .set("Cookie", await cookie(alias));
  const lesson = (overrides = {}) => ({
    classId: classA,
    subjectCode: "MAT",
    date: day(3),
    startTime: "09:00",
    endTime: "09:45",
    topic: "Fractions",
    ...overrides,
  });
  const range = (from, to, extra = "") =>
    "/sessions?from=" + from + "&to=" + to + extra;

  let first;
  await t.test("teacher schedules an assigned class", async () => {
    const res = await post("teacher.mira", "/sessions", lesson());
    assert.equal(res.status, 201);
    assert.equal(res.body.sessions.length, 1);
    first = res.body.sessions[0];
    assert.equal(first.status, "scheduled");
    assert.equal(first.subjectName, "Mathematics");
    assert.equal(first.teacher, "Mira Shah");
    assert.equal(first.schoolClass.section, "A");
    assert.equal(first.version, 1);
    // 09:00 in Asia/Kolkata is 03:30 UTC.
    assert.equal(first.startsAt, day(3) + "T03:30:00.000Z");
    const jobs = await OutboxJob.find({ entityId: first.id }).lean();
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].type, "session.created");
    assert.equal(jobs[0].status, "pending");
    assert.equal(jobs[0].operationKey, "session.created:" + first.id + ":1");
    assert.ok(
      await AuditLog.exists({
        operation: "session.create",
        entityId: first.id,
      }),
    );
  });

  await t.test("rejects unauthorized writers", async () => {
    let res = await post("teacher.ravi", "/sessions", lesson());
    assert.equal(res.status, 404, "other teacher's class");
    res = await post(
      "teacher.mira",
      "/sessions",
      lesson({ subjectCode: "ENG" }),
    );
    assert.equal(res.status, 404, "unassigned subject in own class");
    res = await post("teacher.mira", "/sessions", lesson({ classId: classB }));
    assert.equal(res.status, 404, "unassigned class");
    res = await post("student.anu", "/sessions", lesson({ date: day(4) }));
    assert.equal(res.status, 403);
    res = await post("parent.kavi", "/sessions", lesson({ date: day(4) }));
    assert.equal(res.status, 403);
    res = await request(app)
      .post("/api/v1/sessions")
      .set("Origin", "https://evil.example")
      .set("X-School-Request", "1")
      .set("Cookie", await cookie("teacher.mira"))
      .send(lesson({ date: day(4) }));
    assert.equal(res.status, 403, "CSRF");
    res = await request(app).post("/api/v1/sessions").set(csrf).send(lesson());
    assert.equal(res.status, 401);
  });

  await t.test("validates input", async () => {
    const cases = [
      [lesson({ subjectCode: "ART" }), "invalid_input"],
      [lesson({ classId: "not-an-id" }), "invalid_input"],
      [lesson({ date: day(3).slice(0, 8) + "32" }), "invalid_input"],
      [lesson({ startTime: "9:00" }), "invalid_input"],
      [lesson({ topic: "  " }), "invalid_input"],
      [lesson({ repeatWeeks: 13 }), "invalid_input"],
      [{ ...lesson(), role: "teacher" }, "invalid_input"],
      [lesson({ startTime: "10:00", endTime: "09:00" }), "invalid_time_range"],
      [lesson({ startTime: "10:00", endTime: "10:00" }), "invalid_time_range"],
      [lesson({ date: day(-1) }), "session_in_past"],
    ];
    for (const [body, error] of cases) {
      const res = await post("teacher.mira", "/sessions", body);
      assert.equal(res.status, 422, JSON.stringify(body));
      assert.equal(res.body.error, error, JSON.stringify(body));
    }
  });

  await t.test("blocks overlapping sessions for the class", async () => {
    // Different subject, same class, overlapping time.
    let res = await post(
      "teacher.mira",
      "/sessions",
      lesson({ subjectCode: "SCI", startTime: "09:30", endTime: "10:15" }),
    );
    assert.equal(res.status, 409);
    assert.deepEqual(res.body, { error: "session_conflict", dates: [day(3)] });
    // Touching the end is allowed.
    res = await post(
      "teacher.mira",
      "/sessions",
      lesson({ subjectCode: "SCI", startTime: "09:45", endTime: "10:30" }),
    );
    assert.equal(res.status, 201);
  });

  await t.test("blocks double-booking a teacher across classes", async () => {
    const mira = await User.findOne({ email: "teacher.mira@example.invalid" });
    await Teacher.updateOne(
      { userId: mira._id },
      { $push: { assignments: { classId: classB, subjectCode: "MAT" } } },
    );
    try {
      const res = await post(
        "teacher.mira",
        "/sessions",
        lesson({ classId: classB, startTime: "09:15", endTime: "09:40" }),
      );
      assert.equal(res.status, 409);
    } finally {
      await Teacher.updateOne(
        { userId: mira._id },
        { $pull: { assignments: { classId: classB, subjectCode: "MAT" } } },
      );
    }
  });

  await t.test("creates weekly occurrences atomically", async () => {
    let res = await post(
      "teacher.mira",
      "/sessions",
      lesson({
        date: day(1),
        startTime: "11:00",
        endTime: "11:45",
        repeatWeeks: 3,
      }),
    );
    assert.equal(res.status, 201);
    assert.deepEqual(
      res.body.sessions.map((s) => s.date),
      [day(1), day(8), day(15), day(22)],
    );
    assert.ok(res.body.sessions.every((s) => s.recurring));
    // A series that hits one taken slot is rejected as a whole.
    const before = await ClassSession.countDocuments();
    res = await post(
      "teacher.mira",
      "/sessions",
      lesson({
        subjectCode: "SCI",
        date: day(-6 + 7),
        startTime: "11:30",
        endTime: "12:00",
        repeatWeeks: 2,
      }),
    );
    assert.equal(res.status, 409);
    assert.deepEqual(res.body.dates, [day(1), day(8), day(15)]);
    assert.equal(await ClassSession.countDocuments(), before);
  });

  await t.test(
    "concurrent bookings of one slot: exactly one wins",
    async () => {
      const body = (subjectCode) =>
        lesson({
          subjectCode,
          date: day(5),
          startTime: "14:00",
          endTime: "14:45",
        });
      const results = await Promise.all([
        post("teacher.mira", "/sessions", body("MAT")),
        post("teacher.mira", "/sessions", body("SCI")),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
      assert.equal(
        await ClassSession.countDocuments({ classId: classA, date: day(5) }),
        1,
      );
    },
  );

  await t.test("reads are scoped to role and record", async () => {
    const from = day(0),
      to = day(30);
    const anu = await get("student.anu", range(from, to));
    assert.equal(anu.status, 200);
    assert.ok(anu.body.sessions.length >= 6);
    assert.ok(anu.body.sessions.every((s) => s.schoolClass.section === "A"));
    const ila = await get("student.ila", range(from, to));
    assert.deepEqual(ila.body.sessions, []);
    const ravi = await get("teacher.ravi", range(from, to));
    assert.deepEqual(ravi.body.sessions, []);
    const kavi = await get("parent.kavi", range(from, to));
    assert.equal(kavi.body.sessions.length, anu.body.sessions.length);
    const leela = await get("parent.leela", range(from, to));
    assert.deepEqual(leela.body.sessions, []);
    // A parent may narrow to one verified child but not to someone else's.
    const tej = (await get("parent.leela", "/children")).body.children[0].id;
    const anuId = (await get("parent.kavi", "/children")).body.children[0].id;
    let res = await get("parent.kavi", range(from, to, "&studentId=" + anuId));
    assert.equal(res.body.sessions.length, anu.body.sessions.length);
    res = await get("parent.kavi", range(from, to, "&studentId=" + tej));
    assert.equal(res.status, 404);
    // Single session reads hide records outside scope.
    assert.equal(
      (await get("student.anu", "/sessions/" + first.id)).status,
      200,
    );
    assert.equal(
      (await get("student.ila", "/sessions/" + first.id)).status,
      404,
    );
    assert.equal(
      (await get("teacher.ravi", "/sessions/" + first.id)).status,
      404,
    );
    assert.equal(
      (await get("parent.leela", "/sessions/" + first.id)).status,
      404,
    );
    assert.equal((await get("student.anu", "/sessions/xyz")).status, 422);
    const text = JSON.stringify(kavi.body);
    assert.doesNotMatch(text, /@|passwordHash|teacherUserId/);
  });

  await t.test("validates the date range", async () => {
    for (const path of [
      range(day(5), day(1)),
      range(day(0), day(62)),
      range(day(0), day(1), "&classId=" + classA),
      "/sessions?from=" + day(0),
      range("2026-13-01", day(1)),
    ]) {
      const res = await get("student.anu", path);
      assert.equal(res.status, 422, path);
    }
    assert.equal(
      (await get("student.anu", range(day(0), day(61)))).status,
      200,
    );
  });

  await t.test("edits and reschedules with optimistic versioning", async () => {
    let res = await patch("teacher.mira", "/sessions/" + first.id, {
      version: 1,
      topic: "Fractions and decimals",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.session.version, 2);
    // Stale version is refused.
    res = await patch("teacher.mira", "/sessions/" + first.id, {
      version: 1,
      topic: "Old tab",
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error, "version_conflict");
    // Rescheduling into the SCI lesson at 09:45 conflicts.
    res = await patch("teacher.mira", "/sessions/" + first.id, {
      version: 2,
      startTime: "09:30",
      endTime: "10:00",
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error, "session_conflict");
    // Moving to a free day works and updates the instant.
    res = await patch("teacher.mira", "/sessions/" + first.id, {
      version: 2,
      date: day(6),
      startTime: "08:00",
      endTime: "08:40",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.session.startsAt, day(6) + "T02:30:00.000Z");
    assert.equal(res.body.session.version, 3);
    const types = (await OutboxJob.find({ entityId: first.id }).lean()).map(
      (j) => j.type + ":" + j.entityVersion,
    );
    assert.deepEqual(types.sort(), [
      "session.created:1",
      "session.updated:2",
      "session.updated:3",
    ]);
    assert.ok(
      await AuditLog.exists({
        operation: "session.reschedule",
        entityId: first.id,
      }),
    );
    // Other teachers and students cannot edit.
    res = await patch("teacher.ravi", "/sessions/" + first.id, {
      version: 3,
      topic: "x",
    });
    assert.equal(res.status, 404);
    res = await patch("student.anu", "/sessions/" + first.id, {
      version: 3,
      topic: "x",
    });
    assert.equal(res.status, 403);
    res = await patch("teacher.mira", "/sessions/" + first.id, {
      version: 3,
      teacherUserId: "x",
    });
    assert.equal(res.status, 422);
  });

  await t.test("cancels, frees the slot and locks the record", async () => {
    let res = await post("teacher.mira", "/sessions/" + first.id + "/cancel", {
      version: 3,
      reason: "School event",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.session.status, "cancelled");
    assert.equal(res.body.session.cancelReason, "School event");
    assert.ok(
      await OutboxJob.exists({ entityId: first.id, type: "session.cancelled" }),
    );
    res = await patch("teacher.mira", "/sessions/" + first.id, {
      version: 4,
      topic: "Again",
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error, "session_cancelled");
    res = await post("teacher.mira", "/sessions/" + first.id + "/cancel", {
      version: 4,
    });
    assert.equal(res.status, 409);
    // Students still see the cancelled class, clearly labelled.
    const anu = await get("student.anu", range(day(6), day(6)));
    assert.equal(anu.body.sessions[0].status, "cancelled");
    // The freed slot can be booked again.
    res = await post(
      "teacher.mira",
      "/sessions",
      lesson({ date: day(6), startTime: "08:00", endTime: "08:40" }),
    );
    assert.equal(res.status, 201);
  });

  await t.test("started and finished sessions are protected", async () => {
    const mira = await User.findOne({ email: "teacher.mira@example.invalid" });
    const now = Date.now();
    const base = {
      classId: classA,
      subjectCode: "MAT",
      teacherUserId: mira._id,
      topic: "Live",
      date: today,
      startTime: "00:00",
      endTime: "23:59",
    };
    const [ongoing, done] = await ClassSession.insertMany([
      {
        ...base,
        startsAt: new Date(now - 60000),
        endsAt: new Date(now + 3600000),
      },
      {
        ...base,
        topic: "Done",
        startsAt: new Date(now - 7200000),
        endsAt: new Date(now - 3600000),
      },
    ]);
    let res = await get("student.anu", "/sessions/" + ongoing._id);
    assert.equal(res.body.session.status, "ongoing");
    res = await get("student.anu", "/sessions/" + done._id);
    assert.equal(res.body.session.status, "completed");
    res = await patch("teacher.mira", "/sessions/" + ongoing._id, {
      version: 1,
      topic: "Live: notes added",
    });
    assert.equal(res.status, 200, "topic can change while ongoing");
    res = await patch("teacher.mira", "/sessions/" + ongoing._id, {
      version: 2,
      date: day(9),
    });
    assert.equal(res.body.error, "session_started");
    res = await post("teacher.mira", "/sessions/" + ongoing._id + "/cancel", {
      version: 2,
    });
    assert.equal(res.body.error, "session_started");
    res = await patch("teacher.mira", "/sessions/" + done._id, {
      version: 1,
      topic: "Late edit",
    });
    assert.equal(res.body.error, "session_ended");
    await ClassSession.deleteMany({ _id: { $in: [ongoing._id, done._id] } });
  });

  await t.test("dashboards list upcoming classes in scope", async () => {
    const mira = (await get("teacher.mira", "/dashboard")).body.dashboard;
    assert.ok(mira.upcomingSessions.length > 0);
    assert.ok(mira.upcomingSessions.length <= 5);
    assert.ok(mira.upcomingSessions.every((s) => s.status === "scheduled"));
    const sorted = [...mira.upcomingSessions].sort((a, b) =>
      a.startsAt.localeCompare(b.startsAt),
    );
    assert.deepEqual(mira.upcomingSessions, sorted);
    const ravi = (await get("teacher.ravi", "/dashboard")).body.dashboard;
    assert.deepEqual(ravi.upcomingSessions, []);
    const kavi = (await get("parent.kavi", "/dashboard")).body.dashboard;
    const [anu, ila] = kavi.children;
    assert.ok(anu.upcomingSessions.length > 0);
    assert.deepEqual(ila.upcomingSessions, []);
  });
});
