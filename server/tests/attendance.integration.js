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
import { SchoolClass, Student, User } from "../src/models/school.js";
import { ClassSession, ScheduleLock } from "../src/models/schedule.js";
import { Attendance, Holiday } from "../src/models/attendance.js";
import { OutboxJob } from "../src/models/outbox.js";
import { AuditLog } from "../src/models/security.js";
import { addDays, zoneParts } from "../src/utils/schoolTime.js";

test("attendance on an isolated replica set", async (t) => {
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
    [Attendance, Holiday, ClassSession, ScheduleLock, OutboxJob, AuditLog].map(
      (m) => m.init(),
    ),
  );
  // Use only test-controlled holidays so results don't depend on today's date.
  await Holiday.deleteMany({});
  const app = createApp(config);
  const csrf = { Origin: config.CLIENT_ORIGIN, "X-School-Request": "1" };
  const classA = String((await SchoolClass.findOne({ section: "A" }))._id);
  const classB = String((await SchoolClass.findOne({ section: "B" }))._id);
  const studentId = async (alias) => {
    const user = await User.findOne({ email: alias + "@example.invalid" });
    return String((await Student.findOne({ userId: user._id }))._id);
  };
  const anu = await studentId("student.anu");
  const dev = await studentId("student.dev");
  const ila = await studentId("student.ila");
  const tej = await studentId("student.tej");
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
  const get = async (alias, path, server = app) =>
    request(server)
      .get("/api/v1" + path)
      .set("Cookie", await cookie(alias));
  const save = async (alias, body, server = app) =>
    request(server)
      .put("/api/v1/attendance/roster")
      .set(csrf)
      .set("Cookie", await cookie(alias))
      .send(body);
  const daily = (date, entries, extra = {}) => ({
    classId: classA,
    date,
    entries,
    ...extra,
  });
  const roster = (cls, date) =>
    "/attendance/roster?classId=" + cls + "&date=" + date;
  const audits = (operation) => AuditLog.countDocuments({ operation });
  const jobs = (type) => OutboxJob.countDocuments({ type });

  await t.test("teacher reads the class roster", async () => {
    const res = await get("teacher.mira", roster(classA, day(-1)));
    assert.equal(res.status, 200);
    const r = res.body.roster;
    assert.equal(r.kind, "daily");
    assert.equal(r.editable, true);
    assert.equal(r.holiday, null);
    assert.deepEqual(
      r.students.map((s) => [s.name, s.status, s.version]),
      [
        ["Anu Shah", null, 0],
        ["Dev Roy", null, 0],
      ],
    );
    assert.doesNotMatch(JSON.stringify(r), /@|passwordHash/);
  });

  await t.test("register access is scoped", async () => {
    assert.equal(
      (await get("teacher.ravi", roster(classA, day(-1)))).status,
      404,
    );
    // Any teacher assigned to the class (any subject) keeps the daily register.
    assert.equal(
      (await get("teacher.ravi", roster(classB, day(-1)))).status,
      200,
    );
    assert.equal(
      (await get("student.anu", roster(classA, day(-1)))).status,
      403,
    );
    assert.equal(
      (await get("parent.kavi", roster(classA, day(-1)))).status,
      403,
    );
    for (const path of [
      "/attendance/roster?classId=" + classA,
      "/attendance/roster?classId=" + classA + "&date=" + day(-1) + "&x=1",
      "/attendance/roster?sessionId=" + classA + "&date=" + day(-1),
      roster("nope", day(-1)),
      roster(classA, "2026-02-30"),
    ])
      assert.equal((await get("teacher.mira", path)).status, 422, path);
    let res = await save(
      "teacher.ravi",
      daily(day(-1), [{ studentId: anu, status: "present", version: 0 }]),
    );
    assert.equal(res.status, 404);
    res = await save(
      "parent.kavi",
      daily(day(-1), [{ studentId: anu, status: "present", version: 0 }]),
    );
    assert.equal(res.status, 403);
    res = await request(app)
      .put("/api/v1/attendance/roster")
      .set("Origin", "https://evil.example")
      .set("X-School-Request", "1")
      .set("Cookie", await cookie("teacher.mira"))
      .send(
        daily(day(-1), [{ studentId: anu, status: "present", version: 0 }]),
      );
    assert.equal(res.status, 403, "CSRF");
  });

  await t.test("marks a register with audit and absence notice", async () => {
    const res = await save(
      "teacher.mira",
      daily(day(-1), [
        { studentId: anu, status: "present", version: 0 },
        { studentId: dev, status: "absent", version: 0 },
      ]),
    );
    assert.equal(res.status, 200);
    const r = res.body.roster;
    assert.deepEqual(
      r.students.map((s) => [s.status, s.version]),
      [
        ["present", 1],
        ["absent", 1],
      ],
    );
    assert.equal(r.counts.present, 1);
    assert.equal(r.counts.absent, 1);
    const entry = await AuditLog.findOne({
      operation: "attendance.mark",
    }).lean();
    assert.equal(entry.changes.length, 2);
    assert.deepEqual(entry.fields, ["daily", day(-1)]);
    assert.equal(await jobs("attendance.absent"), 1);
    // Saving the same values again changes nothing and adds no audit or notice.
    const again = await save(
      "teacher.mira",
      daily(day(-1), [
        { studentId: anu, status: "present", version: 1 },
        { studentId: dev, status: "absent", version: 1 },
      ]),
    );
    assert.equal(again.status, 200);
    assert.equal(await audits("attendance.mark"), 1);
    assert.equal(await jobs("attendance.absent"), 1);
  });

  await t.test("rejects stale versions", async () => {
    const res = await save(
      "teacher.mira",
      daily(day(-1), [{ studentId: anu, status: "late", version: 0 }]),
    );
    assert.equal(res.status, 409);
    assert.equal(res.body.error, "attendance_conflict");
    const r = (await get("teacher.mira", roster(classA, day(-1)))).body.roster;
    assert.equal(r.students[0].status, "present");
  });

  await t.test("corrections keep before/after values and reason", async () => {
    const res = await save(
      "teacher.mira",
      daily(day(-1), [{ studentId: anu, status: "late", version: 1 }], {
        reason: "Bus was delayed",
      }),
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.roster.students[0].version, 2);
    const entry = await AuditLog.findOne({
      operation: "attendance.correct",
    }).lean();
    assert.deepEqual(entry.changes, [
      { studentId: anu, from: "present", to: "late" },
    ]);
    assert.equal(entry.reason, "Bus was delayed");
    // Correcting an absence to present adds no new absence notice.
    await save(
      "teacher.mira",
      daily(day(-1), [{ studentId: dev, status: "present", version: 1 }]),
    );
    assert.equal(await jobs("attendance.absent"), 1);
  });

  await t.test("validates students, dates and holidays", async () => {
    let res = await save(
      "teacher.mira",
      daily(day(-1), [{ studentId: ila, status: "present", version: 0 }]),
    );
    assert.equal(res.body.error, "unknown_student");
    res = await save(
      "teacher.mira",
      daily(day(-1), [
        { studentId: anu, status: "late", version: 2 },
        { studentId: anu, status: "late", version: 2 },
      ]),
    );
    assert.equal(res.status, 422);
    res = await save(
      "teacher.mira",
      daily(day(-1), [{ studentId: anu, status: "sick", version: 2 }]),
    );
    assert.equal(res.status, 422);
    res = await save(
      "teacher.mira",
      daily(day(1), [{ studentId: anu, status: "present", version: 0 }]),
    );
    assert.equal(res.body.error, "future_date");
    const future = (await get("teacher.mira", roster(classA, day(1)))).body
      .roster;
    assert.equal(future.editable, false);
    assert.equal(future.closedReason, "future_date");
    await Holiday.create({ date: day(-2), name: "Test holiday" });
    res = await save(
      "teacher.mira",
      daily(day(-2), [{ studentId: anu, status: "present", version: 0 }]),
    );
    assert.equal(res.body.error, "holiday");
    const off = (await get("teacher.mira", roster(classA, day(-2)))).body
      .roster;
    assert.equal(off.holiday, "Test holiday");
    assert.equal(off.editable, false);
  });

  await t.test(
    "daily records are unique per student, date and class",
    async () => {
      const mira = await User.findOne({
        email: "teacher.mira@example.invalid",
      });
      await assert.rejects(
        Attendance.create({
          kind: "daily",
          studentId: anu,
          classId: classA,
          date: day(-1),
          status: "absent",
          markedBy: mira._id,
        }),
        /E11000/,
      );
    },
  );

  await t.test(
    "two teachers marking the same student at once: one wins",
    async () => {
      const body = (status) =>
        daily(day(-6), [{ studentId: anu, status, version: 0 }]);
      const results = await Promise.all([
        save("teacher.mira", body("present")),
        save("teacher.mira", body("absent")),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      assert.equal(
        await Attendance.countDocuments({
          kind: "daily",
          studentId: anu,
          date: day(-6),
        }),
        1,
      );
      await Attendance.deleteMany({ date: day(-6) });
    },
  );

  let pastSession, futureSession, cancelledSession;
  await t.test("session attendance is separate and scoped", async () => {
    const mira = await User.findOne({ email: "teacher.mira@example.invalid" });
    const now = Date.now();
    const base = {
      classId: classA,
      subjectCode: "MAT",
      teacherUserId: mira._id,
      topic: "Algebra",
      date: day(-1),
      startTime: "09:00",
      endTime: "09:45",
    };
    [pastSession, futureSession, cancelledSession] =
      await ClassSession.insertMany([
        {
          ...base,
          startsAt: new Date(now - 7200000),
          endsAt: new Date(now - 3600000),
        },
        {
          ...base,
          date: day(1),
          startsAt: new Date(now + 86400000),
          endsAt: new Date(now + 90000000),
        },
        {
          ...base,
          startsAt: new Date(now - 7200000),
          endsAt: new Date(now - 3600000),
          status: "cancelled",
        },
      ]);
    const body = (id, status = "present") => ({
      sessionId: String(id),
      entries: [{ studentId: anu, status, version: 0 }],
    });
    let res = await save("teacher.mira", body(pastSession._id));
    assert.equal(res.status, 200);
    assert.equal(res.body.roster.kind, "session");
    assert.equal(res.body.roster.session.subjectName, "Mathematics");
    // The daily record for the same student and date is untouched.
    const dailyRow = await Attendance.findOne({
      kind: "daily",
      studentId: anu,
      date: day(-1),
    }).lean();
    assert.equal(dailyRow.status, "late");
    assert.equal(
      await Attendance.countDocuments({ kind: "session", studentId: anu }),
      1,
    );
    res = await save("teacher.mira", body(futureSession._id));
    assert.equal(res.body.error, "session_not_started");
    res = await save("teacher.mira", body(cancelledSession._id));
    assert.equal(res.body.error, "session_cancelled");
    res = await save("teacher.ravi", body(pastSession._id));
    assert.equal(res.status, 404);
    res = await get(
      "teacher.ravi",
      "/attendance/roster?sessionId=" + pastSession._id,
    );
    assert.equal(res.status, 404);
    // Session marks don't raise daily absence notices.
    const before = await jobs("attendance.absent");
    await save("teacher.mira", {
      sessionId: String(pastSession._id),
      entries: [{ studentId: dev, status: "absent", version: 0 }],
    });
    assert.equal(await jobs("attendance.absent"), before);
  });

  await t.test("summaries follow the formula and skip holidays", async () => {
    // Anu: day -1 late, -3 present, -4 absent, -5 leave, and a stray mark on
    // the holiday (day -2) that must not count.
    for (const [n, status] of [
      [-3, "present"],
      [-4, "absent"],
      [-5, "leave"],
    ]) {
      const res = await save(
        "teacher.mira",
        daily(day(n), [{ studentId: anu, status, version: 0 }]),
      );
      assert.equal(res.status, 200);
    }
    const mira = await User.findOne({ email: "teacher.mira@example.invalid" });
    await Attendance.create({
      kind: "daily",
      studentId: anu,
      classId: classA,
      date: day(-2),
      status: "absent",
      markedBy: mira._id,
    });
    const range = "from=" + day(-10) + "&to=" + today;
    const res = await get("student.anu", "/attendance/summary?" + range);
    assert.equal(res.status, 200);
    const s = res.body.summary;
    assert.equal(s.student.name, "Anu Shah");
    assert.deepEqual(
      s.days.map((d) => d.date),
      [day(-5), day(-4), day(-3), day(-1)],
    );
    assert.deepEqual(s.holidays, [{ date: day(-2), name: "Test holiday" }]);
    assert.equal(s.daily.present, 1);
    assert.equal(s.daily.late, 1);
    assert.equal(s.daily.absent, 1);
    assert.equal(s.daily.leave, 1);
    // (present 1 + late 1) / (present 1 + late 1 + absent 1) = 66.7%
    assert.equal(s.daily.attended, 2);
    assert.equal(s.daily.counted, 3);
    assert.equal(s.daily.percentage, 66.7);
    assert.deepEqual(s.policy, {
      lateCountsAsPresent: true,
      leave: "exclude",
      lowThreshold: 75,
      lowMinDays: 5,
    });
    assert.deepEqual(
      s.sessions.map((x) => [x.code, x.present, x.percentage]),
      [["MAT", 1, 100]],
    );

    // A stricter policy changes only the arithmetic.
    const strict = createApp({
      ...config,
      ATTENDANCE_LATE_COUNTS_PRESENT: false,
      ATTENDANCE_LEAVE_POLICY: "absent",
    });
    const s2 = (
      await get("student.anu", "/attendance/summary?" + range, strict)
    ).body.summary;
    assert.equal(s2.daily.attended, 1);
    assert.equal(s2.daily.counted, 4);
    assert.equal(s2.daily.percentage, 25);
  });

  await t.test("summary access is scoped", async () => {
    const range = "from=" + day(-10) + "&to=" + today;
    let res = await get(
      "parent.kavi",
      "/attendance/summary?" + range + "&studentId=" + anu,
    );
    assert.equal(res.body.summary.daily.percentage, 66.7);
    res = await get(
      "parent.kavi",
      "/attendance/summary?" + range + "&studentId=" + tej,
    );
    assert.equal(res.status, 404);
    res = await get(
      "parent.leela",
      "/attendance/summary?" + range + "&studentId=" + tej,
    );
    assert.equal(res.body.summary.student.name, "Tej Das");
    assert.deepEqual(res.body.summary.days, []);
    assert.equal(res.body.summary.daily.percentage, null);
    res = await get("student.ila", "/attendance/summary?" + range);
    assert.deepEqual(res.body.summary.days, []);
    res = await get(
      "student.anu",
      "/attendance/summary?" + range + "&studentId=" + ila,
    );
    assert.equal(res.status, 422);
    res = await get("teacher.mira", "/attendance/summary?" + range);
    assert.equal(res.status, 403);
    res = await get(
      "student.anu",
      "/attendance/summary?from=" + day(-400) + "&to=" + today,
    );
    assert.equal(res.body.error, "invalid_range");
    res = await get(
      "student.anu",
      "/attendance/summary?from=" + today + "&to=" + day(-1),
    );
    assert.equal(res.body.error, "invalid_range");
  });

  await t.test("class summary gives each student's counts", async () => {
    const path =
      "/attendance/class-summary?classId=" +
      classA +
      "&from=" +
      day(-10) +
      "&to=" +
      today;
    const res = await get("teacher.mira", path);
    assert.equal(res.status, 200);
    const s = res.body.summary;
    assert.equal(s.markedDays, 4);
    const [a, d] = s.students;
    assert.equal(a.name, "Anu Shah");
    assert.equal(a.percentage, 66.7);
    assert.equal(d.name, "Dev Roy");
    assert.equal(d.present, 1);
    assert.equal(d.percentage, 100);
    assert.equal((await get("teacher.ravi", path)).status, 404);
    assert.equal((await get("student.anu", path)).status, 403);
  });

  await t.test("low attendance is queued once per month", async () => {
    const days = ["2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08"];
    const statuses = ["absent", "absent", "present", "present"];
    for (let i = 0; i < days.length; i++)
      await save(
        "teacher.mira",
        daily(days[i], [{ studentId: dev, status: statuses[i], version: 0 }]),
      );
    // Four counted days: below the five-day minimum, so no notice yet.
    assert.equal(await jobs("attendance.low"), 0);
    await save(
      "teacher.mira",
      daily("2026-10-09", [{ studentId: dev, status: "absent", version: 0 }]),
    );
    const low = await OutboxJob.findOne({ type: "attendance.low" }).lean();
    assert.equal(low.operationKey, "attendance.low:" + dev + ":2026-10");
    assert.equal(low.payload.percentage, 40);
    await save(
      "teacher.mira",
      daily("2026-10-12", [{ studentId: dev, status: "absent", version: 0 }]),
    );
    assert.equal(await jobs("attendance.low"), 1);
  });

  await t.test("notices can be switched off", async () => {
    const quiet = createApp({ ...config, ATTENDANCE_NOTIFY: false });
    const before = await OutboxJob.countDocuments();
    const res = await save(
      "teacher.mira",
      daily("2026-10-13", [{ studentId: dev, status: "absent", version: 0 }]),
      quiet,
    );
    assert.equal(res.status, 200);
    assert.equal(await OutboxJob.countDocuments(), before);
  });
});
