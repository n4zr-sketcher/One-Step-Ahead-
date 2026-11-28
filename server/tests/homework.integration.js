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
import { Homework, HomeworkProgress } from "../src/models/homework.js";
import { OutboxJob } from "../src/models/outbox.js";
import { AuditLog } from "../src/models/security.js";
import { addDays, zoneParts } from "../src/utils/schoolTime.js";

test("homework on an isolated replica set", async (t) => {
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
    [
      Homework,
      HomeworkProgress,
      ClassSession,
      ScheduleLock,
      OutboxJob,
      AuditLog,
    ].map((m) => m.init()),
  );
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
  const send = (method) => async (alias, path, body) => {
    const agent = request(app);
    return agent[method]("/api/v1" + path)
      .set(csrf)
      .set("Cookie", await cookie(alias))
      .send(body);
  };
  const post = send("post");
  const patch = send("patch");
  const put = send("put");
  const get = async (alias, path) =>
    request(app)
      .get("/api/v1" + path)
      .set("Cookie", await cookie(alias));
  const task = (over = {}) => ({
    classId: classA,
    subjectCode: "MAT",
    title: "Fractions worksheet",
    description: "Questions 1–10",
    dueDate: day(3),
    ...over,
  });
  const jobs = (type) => OutboxJob.countDocuments({ type });

  let hw;
  await t.test(
    "teacher sets homework; every student gets a progress row",
    async () => {
      const res = await post(
        "teacher.mira",
        "/homework",
        task({ dueTime: "17:00" }),
      );
      assert.equal(res.status, 201);
      hw = res.body.homework;
      assert.equal(hw.subjectName, "Mathematics");
      assert.equal(hw.dueTime, "17:00");
      // 17:00 IST = 11:30 UTC
      assert.equal(hw.dueAt, day(3) + "T11:30:00.000Z");
      assert.deepEqual(
        hw.students.map((s) => [s.name, s.status, s.version]),
        [
          ["Anu Shah", "pending", 1],
          ["Dev Roy", "pending", 1],
        ],
      );
      assert.equal(
        await HomeworkProgress.countDocuments({ homeworkId: hw.id }),
        2,
      );
      assert.equal(await jobs("homework.created"), 1);
      assert.ok(
        await AuditLog.exists({
          operation: "homework.create",
          entityId: hw.id,
        }),
      );
      // Without a time, work is due by the end of the day in the school timezone.
      const noTime = await post(
        "teacher.mira",
        "/homework",
        task({ title: "Read ch. 2" }),
      );
      assert.equal(noTime.body.homework.dueAt, day(3) + "T18:30:00.000Z");
    },
  );

  await t.test(
    "writes are limited to the class's subject teacher",
    async () => {
      let res = await post("teacher.ravi", "/homework", task());
      assert.equal(res.status, 404);
      res = await post("teacher.mira", "/homework", task({ classId: classB }));
      assert.equal(res.status, 404);
      res = await post("student.anu", "/homework", task());
      assert.equal(res.status, 403);
      res = await post("parent.kavi", "/homework", task());
      assert.equal(res.status, 403);
      res = await patch("teacher.ravi", "/homework/" + hw.id, {
        version: 1,
        title: "x",
      });
      assert.equal(res.status, 404);
      res = await patch("student.anu", "/homework/" + hw.id, {
        version: 1,
        title: "x",
      });
      assert.equal(res.status, 403);
    },
  );

  await t.test("validates dates, times and session links", async () => {
    const cases = [
      [task({ dueDate: day(-1) }), "due_in_past"],
      [task({ dueDate: today, dueTime: "00:00" }), "due_in_past"],
      [task({ dueDate: "2026-02-30" }), "invalid_input"],
      [task({ dueTime: "5pm" }), "invalid_input"],
      [task({ title: " " }), "invalid_input"],
      [task({ subjectCode: "ART" }), "invalid_input"],
      [{ ...task(), status: "removed" }, "invalid_input"],
      [task({ sessionId: classA }), "invalid_session"],
    ];
    for (const [body, error] of cases) {
      const res = await post("teacher.mira", "/homework", body);
      assert.equal(res.status, 422, JSON.stringify(body));
      assert.equal(res.body.error, error, JSON.stringify(body));
    }
    const mira = await User.findOne({ email: "teacher.mira@example.invalid" });
    const base = {
      classId: classA,
      teacherUserId: mira._id,
      topic: "Lesson",
      date: day(2),
      startTime: "09:00",
      endTime: "09:45",
      startsAt: new Date(Date.now() + 86400000),
      endsAt: new Date(Date.now() + 90000000),
    };
    const [sci, cancelled, mat] = await ClassSession.insertMany([
      { ...base, subjectCode: "SCI" },
      { ...base, subjectCode: "MAT", status: "cancelled" },
      { ...base, subjectCode: "MAT", startTime: "11:00", endTime: "11:45" },
    ]);
    let res = await post(
      "teacher.mira",
      "/homework",
      task({ sessionId: String(sci._id) }),
    );
    assert.equal(res.body.error, "invalid_session", "other subject");
    res = await post(
      "teacher.mira",
      "/homework",
      task({ sessionId: String(cancelled._id) }),
    );
    assert.equal(res.body.error, "invalid_session", "cancelled");
    res = await post(
      "teacher.mira",
      "/homework",
      task({ sessionId: String(mat._id) }),
    );
    assert.equal(res.status, 201);
    assert.equal(res.body.homework.sessionId, String(mat._id));
  });

  await t.test("one student's progress never changes another's", async () => {
    let res = await put("student.anu", "/homework/" + hw.id + "/progress", {
      status: "completed",
      version: 1,
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.homework.progress.status, "completed");
    assert.equal(res.body.homework.progress.completedLate, false);
    const devView = (await get("student.dev", "/homework/" + hw.id)).body
      .homework;
    assert.equal(devView.progress.status, "pending");
    const teacher = (await get("teacher.mira", "/homework/" + hw.id)).body
      .homework;
    assert.deepEqual(
      teacher.students.map((s) => s.status),
      ["completed", "pending"],
    );
    assert.equal(await jobs("homework.progress"), 1);
    // Reopen, then complete again.
    res = await put("student.anu", "/homework/" + hw.id + "/progress", {
      status: "pending",
      version: 2,
    });
    assert.equal(res.body.homework.progress.status, "pending");
    assert.equal(res.body.homework.progress.completedAt, null);
    res = await put("student.anu", "/homework/" + hw.id + "/progress", {
      status: "completed",
      version: 3,
    });
    assert.equal(res.body.homework.progress.version, 4);
    // Stale version is refused; repeating the same status is a no-op.
    res = await put("student.anu", "/homework/" + hw.id + "/progress", {
      status: "pending",
      version: 3,
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error, "progress_conflict");
    const before = await jobs("homework.progress");
    res = await put("student.anu", "/homework/" + hw.id + "/progress", {
      status: "completed",
      version: 4,
    });
    assert.equal(res.status, 200);
    assert.equal(await jobs("homework.progress"), before);
  });

  await t.test("parents read their child's progress only", async () => {
    let res = await get("parent.kavi", "/homework?studentId=" + anu);
    assert.equal(res.status, 200);
    const item = res.body.homework.find((h) => h.id === hw.id);
    assert.equal(item.progress.status, "completed");
    res = await get("parent.kavi", "/homework/" + hw.id + "?studentId=" + anu);
    assert.equal(res.body.homework.progress.status, "completed");
    res = await put("parent.kavi", "/homework/" + hw.id + "/progress", {
      status: "pending",
      version: 4,
    });
    assert.equal(res.status, 403);
    res = await get("parent.kavi", "/homework?studentId=" + tej);
    assert.equal(res.status, 404);
    // Tej's parent sees nothing from class 8A.
    res = await get("parent.leela", "/homework/" + hw.id + "?studentId=" + tej);
    assert.equal(res.status, 404);
    res = await get("parent.leela", "/homework?studentId=" + tej);
    assert.deepEqual(res.body.homework, []);
  });

  await t.test(
    "other classes and teachers can't see or change it",
    async () => {
      assert.equal(
        (await get("student.ila", "/homework/" + hw.id)).status,
        404,
      );
      assert.deepEqual(
        (await get("student.ila", "/homework")).body.homework,
        [],
      );
      assert.equal(
        (await get("teacher.ravi", "/homework/" + hw.id)).status,
        404,
      );
      assert.deepEqual(
        (await get("teacher.ravi", "/homework")).body.homework,
        [],
      );
      const res = await put("student.ila", "/homework/" + hw.id + "/progress", {
        status: "completed",
        version: 0,
      });
      assert.equal(res.status, 404);
      for (const path of [
        "/homework?status=late",
        "/homework?studentId=" + anu,
        "/homework?foo=1",
        "/homework/not-an-id",
      ])
        assert.equal((await get("student.anu", path)).status, 422, path);
      assert.equal(
        (await get("teacher.mira", "/homework?status=pending")).status,
        422,
      );
    },
  );

  await t.test("teacher list shows completion counts", async () => {
    const res = await get("teacher.mira", "/homework");
    const item = res.body.homework.find((h) => h.id === hw.id);
    assert.deepEqual(item.counts, {
      students: 2,
      completed: 1,
      pending: 1,
      overdue: 0,
    });
  });

  let past;
  await t.test("overdue is derived from the due time per student", async () => {
    const mira = await User.findOne({ email: "teacher.mira@example.invalid" });
    past = await Homework.create({
      classId: classA,
      subjectCode: "SCI",
      teacherUserId: mira._id,
      title: "Lab report",
      dueDate: day(-2),
      dueAt: new Date(Date.now() - 3600000),
    });
    await HomeworkProgress.insertMany([
      { homeworkId: past._id, studentId: anu },
      { homeworkId: past._id, studentId: dev },
    ]);
    const anuList = (await get("student.anu", "/homework?status=overdue")).body
      .homework;
    assert.deepEqual(
      anuList.map((h) => h.title),
      ["Lab report"],
    );
    // Late completion is allowed and flagged.
    const res = await put(
      "student.anu",
      "/homework/" + past._id + "/progress",
      {
        status: "completed",
        version: 1,
      },
    );
    assert.equal(res.body.homework.progress.status, "completed");
    assert.equal(res.body.homework.progress.completedLate, true);
    const devList = (await get("student.dev", "/homework?status=overdue")).body
      .homework;
    assert.deepEqual(
      devList.map((h) => h.title),
      ["Lab report"],
    );
    const counts = (await get("teacher.mira", "/homework")).body.homework.find(
      (h) => h.id === String(past._id),
    ).counts;
    assert.deepEqual(counts, {
      students: 2,
      completed: 1,
      pending: 0,
      overdue: 1,
    });
    const pending = (await get("student.anu", "/homework?status=pending")).body
      .homework;
    assert.ok(pending.every((h) => h.progress.status === "pending"));
    const completed = (await get("student.anu", "/homework?status=completed"))
      .body.homework;
    assert.deepEqual(completed.map((h) => h.title).sort(), [
      "Fractions worksheet",
      "Lab report",
    ]);
  });

  await t.test("edits are versioned and keep dates valid", async () => {
    let res = await patch("teacher.mira", "/homework/" + hw.id, {
      version: 1,
      title: "Fractions worksheet (updated)",
      dueTime: null,
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.homework.version, 2);
    assert.equal(res.body.homework.dueTime, null);
    assert.equal(res.body.homework.dueAt, day(3) + "T18:30:00.000Z");
    // Students' progress is untouched by the edit.
    assert.equal(res.body.homework.students[0].status, "completed");
    res = await patch("teacher.mira", "/homework/" + hw.id, {
      version: 1,
      title: "Stale",
    });
    assert.equal(res.body.error, "version_conflict");
    res = await patch("teacher.mira", "/homework/" + hw.id, {
      version: 2,
      dueDate: day(-1),
    });
    assert.equal(res.body.error, "due_in_past");
    res = await patch("teacher.mira", "/homework/" + hw.id, {
      version: 2,
      dueDate: day(5),
      dueTime: "08:00",
    });
    assert.equal(res.body.homework.dueAt, day(5) + "T02:30:00.000Z");
    res = await patch("teacher.mira", "/homework/" + hw.id, {
      version: 3,
      classId: classB,
    });
    assert.equal(res.status, 422, "class can't be changed");
    assert.ok(
      await AuditLog.exists({ operation: "homework.update", entityId: hw.id }),
    );
    assert.equal(await jobs("homework.updated"), 2);
  });

  await t.test("removal hides it from families and locks it", async () => {
    let res = await post("teacher.mira", "/homework/" + hw.id + "/remove", {
      version: 1,
    });
    assert.equal(res.body.error, "version_conflict");
    res = await post("teacher.mira", "/homework/" + hw.id + "/remove", {
      version: 3,
    });
    assert.equal(res.status, 200);
    assert.equal(await jobs("homework.removed"), 1);
    assert.equal((await get("student.anu", "/homework/" + hw.id)).status, 404);
    const list = (await get("student.anu", "/homework")).body.homework;
    assert.ok(!list.some((h) => h.id === hw.id));
    res = await patch("teacher.mira", "/homework/" + hw.id, {
      version: 4,
      title: "Back",
    });
    assert.equal(res.body.error, "homework_removed");
    res = await put("student.dev", "/homework/" + hw.id + "/progress", {
      status: "completed",
      version: 1,
    });
    assert.equal(res.status, 404);
    // Progress rows are kept for the record.
    assert.equal(
      await HomeworkProgress.countDocuments({ homeworkId: hw.id }),
      2,
    );
  });

  await t.test(
    "students added later and simultaneous taps are handled",
    async () => {
      const res = await post(
        "teacher.mira",
        "/homework",
        task({ title: "Spelling" }),
      );
      const id = res.body.homework.id;
      // Simulate a student who joined after the work was set: no progress row yet.
      await HomeworkProgress.deleteOne({ homeworkId: id, studentId: dev });
      const view = (await get("student.dev", "/homework/" + id)).body.homework;
      assert.equal(view.progress.status, "pending");
      assert.equal(view.progress.version, 0);
      const results = await Promise.all([
        put("student.dev", "/homework/" + id + "/progress", {
          status: "completed",
          version: 0,
        }),
        put("student.dev", "/homework/" + id + "/progress", {
          status: "completed",
          version: 0,
        }),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      assert.equal(
        await HomeworkProgress.countDocuments({
          homeworkId: id,
          studentId: dev,
        }),
        1,
      );
    },
  );

  await t.test("dashboards list unfinished work soonest first", async () => {
    const anuDash = (await get("student.anu", "/dashboard")).body.dashboard;
    const due = anuDash.student.homeworkDue;
    assert.ok(due.length >= 1 && due.length <= 5);
    assert.ok(!due.some((h) => h.title === "Lab report"), "completed excluded");
    const sorted = [...due].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    assert.deepEqual(due, sorted);
    const devDash = (await get("student.dev", "/dashboard")).body.dashboard;
    assert.equal(devDash.student.homeworkDue[0].title, "Lab report");
    assert.equal(devDash.student.homeworkDue[0].progress.status, "overdue");
    const kavi = (await get("parent.kavi", "/dashboard")).body.dashboard;
    assert.deepEqual(kavi.children[1].homeworkDue, []);
    assert.doesNotMatch(JSON.stringify(kavi), /@|passwordHash|teacherUserId/);
  });
});
