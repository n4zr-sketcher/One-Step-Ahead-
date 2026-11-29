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
import { Assessment, Mark } from "../src/models/results.js";
import { OutboxJob } from "../src/models/outbox.js";
import { AuditLog } from "../src/models/security.js";
import { ScheduleLock } from "../src/models/schedule.js";

test("marks and results on an isolated replica set", async (t) => {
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
    [Assessment, Mark, OutboxJob, AuditLog, ScheduleLock].map((m) => m.init()),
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
  const ila = await studentId("student.ila");
  const tej = await studentId("student.tej");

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
  const send =
    (method) =>
    async (alias, path, body, server = app) => {
      const agent = request(server);
      return agent[method]("/api/v1" + path)
        .set(csrf)
        .set("Cookie", await cookie(alias))
        .send(body);
    };
  const post = send("post");
  const patch = send("patch");
  const put = send("put");
  const get = async (alias, path, server = app) =>
    request(server)
      .get("/api/v1" + path)
      .set("Cookie", await cookie(alias));
  const exam = (over = {}) => ({
    classId: classA,
    subjectCode: "MAT",
    category: "unit_test",
    name: "Unit test 1",
    date: "2026-11-20",
    maxMarks: 50,
    passMarks: 20,
    ...over,
  });
  const results = async (alias, extra = "") =>
    (await get(alias, "/results" + extra)).body.results;
  const subject = (r, code) => r.subjects.find((s) => s.code === code);

  let mat;
  await t.test(
    "teacher creates an assessment for an assigned subject",
    async () => {
      const res = await post("teacher.mira", "/assessments", exam());
      assert.equal(res.status, 201);
      mat = res.body.assessment;
      assert.equal(mat.status, "draft");
      assert.equal(mat.categoryLabel, "Unit test");
      assert.deepEqual(
        mat.students.map((s) => [s.name, s.score, s.absent, s.entered]),
        [
          ["Anu Shah", null, false, false],
          ["Dev Roy", null, false, false],
        ],
      );
      assert.ok(await AuditLog.exists({ operation: "assessment.create" }));
    },
  );

  await t.test("scope and validation", async () => {
    assert.equal(
      (await post("teacher.ravi", "/assessments", exam())).status,
      404,
    );
    assert.equal(
      (await post("teacher.mira", "/assessments", exam({ classId: classB })))
        .status,
      404,
    );
    assert.equal(
      (await post("student.anu", "/assessments", exam())).status,
      403,
    );
    assert.equal(
      (await post("parent.kavi", "/assessments", exam())).status,
      403,
    );
    for (const [body, error] of [
      [exam({ passMarks: 60 }), "invalid_pass_marks"],
      [exam({ category: "olympiad" }), "invalid_input"],
      [exam({ maxMarks: 0 }), "invalid_input"],
      [exam({ maxMarks: 12.5 }), "invalid_input"],
      [exam({ passMarks: 10.123 }), "invalid_input"],
      [exam({ subjectCode: "ART" }), "invalid_input"],
      [exam({ date: "2026-02-30" }), "invalid_input"],
      [{ ...exam(), published: true }, "invalid_input"],
    ]) {
      const res = await post("teacher.mira", "/assessments", body);
      assert.equal(res.status, 422, JSON.stringify(body));
      assert.equal(res.body.error, error, JSON.stringify(body));
    }
    assert.equal(
      (await get("teacher.ravi", "/assessments/" + mat.id)).status,
      404,
    );
    assert.equal(
      (await get("student.anu", "/assessments/" + mat.id)).status,
      403,
    );
    assert.deepEqual(
      (await get("teacher.ravi", "/assessments")).body.assessments,
      [],
    );
    assert.equal((await get("student.anu", "/assessments")).status, 403);
  });

  await t.test(
    "marks: bounds, absent, zero and not entered are distinct",
    async () => {
      const path = "/assessments/" + mat.id + "/marks";
      for (const [entries, error] of [
        [[{ studentId: anu, score: 51, absent: false }], "score_out_of_range"],
        [[{ studentId: anu, score: 10, absent: true }], "invalid_input"],
        [[{ studentId: anu, score: -1, absent: false }], "invalid_input"],
        [[{ studentId: ila, score: 10, absent: false }], "unknown_student"],
        [
          [
            { studentId: anu, score: 10, absent: false },
            { studentId: anu, score: 11, absent: false },
          ],
          "invalid_input",
        ],
      ]) {
        const res = await put("teacher.mira", path, { version: 1, entries });
        assert.equal(res.status, 422, JSON.stringify(entries));
        assert.equal(res.body.error, error);
      }
      let res = await put("teacher.mira", path, {
        version: 1,
        entries: [
          { studentId: anu, score: 45, absent: false },
          { studentId: dev, score: null, absent: true },
        ],
      });
      assert.equal(res.status, 200);
      const a = res.body.assessment;
      assert.equal(a.version, 2);
      assert.deepEqual(
        a.students.map((s) => [s.score, s.absent, s.entered]),
        [
          [45, false, true],
          [null, true, true],
        ],
      );
      assert.deepEqual(a.summary, {
        students: 2,
        entered: 2,
        absent: 1,
        average: 45,
        highest: 45,
        passed: 1,
      });
      res = await put("teacher.mira", path, {
        version: 1,
        entries: [{ studentId: anu, score: 1, absent: false }],
      });
      assert.equal(res.body.error, "version_conflict");
      assert.ok(await AuditLog.exists({ operation: "marks.update" }));
    },
  );

  await t.test("drafts never reach students or parents", async () => {
    const r = await results("student.anu");
    assert.deepEqual(r.subjects, []);
    assert.equal(r.overall.percentage, null);
    const kavi = await results("parent.kavi", "?studentId=" + anu);
    assert.deepEqual(kavi.subjects, []);
    const dash = (await get("student.anu", "/dashboard")).body.dashboard;
    assert.deepEqual(dash.student.recentResults, []);
    const report = (await get("student.anu", "/results/report")).body.report;
    assert.deepEqual(report.subjects, []);
  });

  await t.test("publishing needs every student entered", async () => {
    const sci = (
      await post(
        "teacher.mira",
        "/assessments",
        exam({
          subjectCode: "SCI",
          name: "Term exam",
          category: "term_exam",
          maxMarks: 100,
          passMarks: 33,
          date: "2026-11-25",
        }),
      )
    ).body.assessment;
    await put("teacher.mira", "/assessments/" + sci.id + "/marks", {
      version: 1,
      entries: [{ studentId: anu, score: 30, absent: false }],
    });
    let res = await post(
      "teacher.mira",
      "/assessments/" + sci.id + "/publish",
      {
        version: 2,
      },
    );
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: "marks_incomplete", missing: 1 });
    // A zero is a real mark, not a missing one.
    await put("teacher.mira", "/assessments/" + sci.id + "/marks", {
      version: 2,
      entries: [{ studentId: dev, score: 0, absent: false }],
    });
    res = await post("teacher.mira", "/assessments/" + sci.id + "/publish", {
      version: 3,
    });
    assert.equal(res.status, 200);
  });

  await t.test(
    "publish shows results with weighted totals and grades",
    async () => {
      let res = await post(
        "teacher.mira",
        "/assessments/" + mat.id + "/publish",
        {
          version: 1,
        },
      );
      assert.equal(res.body.error, "version_conflict");
      res = await post("teacher.mira", "/assessments/" + mat.id + "/publish", {
        version: 2,
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.assessment.status, "published");
      assert.equal(res.body.assessment.published.version, 1);
      assert.equal(res.body.assessment.unpublishedChanges, false);
      assert.ok(
        await AuditLog.exists({
          operation: "results.publish",
          entityId: mat.id,
        }),
      );
      assert.equal(
        await OutboxJob.countDocuments({ type: "results.published" }),
        2,
      );
      res = await post("teacher.mira", "/assessments/" + mat.id + "/publish", {
        version: 3,
      });
      assert.equal(res.body.error, "nothing_to_publish");

      const r = await results("student.anu");
      const m = subject(r, "MAT");
      assert.equal(m.assessments[0].score, 45);
      assert.equal(m.assessments[0].percentage, 90);
      assert.equal(m.assessments[0].grade, "A2");
      assert.equal(m.assessments[0].passed, true);
      // (45 + 30) / (50 + 100) = 50%, not the 60% average of 90% and 30%.
      assert.equal(r.overall.earned, 75);
      assert.equal(r.overall.maximum, 150);
      assert.equal(r.overall.percentage, 50);
      assert.equal(r.overall.grade, "C2");
      assert.equal(r.overall.passed, true);
      assert.equal(r.overall.allSubjectsPassed, false, "SCI 30% is below 33%");
      assert.deepEqual(
        r.trend.map((x) => [x.date, x.percentage]),
        [
          ["2026-11-20", 90],
          ["2026-11-25", 30],
        ],
      );
      assert.deepEqual(r.policy.gradeScale[0], { label: "A1", min: 91 });

      // Dev: absent in MAT (left out by default), zero in SCI.
      const d = await results("student.dev");
      assert.equal(subject(d, "MAT").assessments[0].status, "absent");
      assert.equal(subject(d, "MAT").total.percentage, null);
      assert.equal(subject(d, "SCI").assessments[0].status, "scored");
      assert.equal(subject(d, "SCI").assessments[0].score, 0);
      assert.equal(d.overall.maximum, 100);
      assert.equal(d.overall.percentage, 0);
      assert.equal(d.overall.passed, false);
      // With absent counted as zero, the MAT maximum joins the total.
      const zero = createApp({ ...config, RESULT_ABSENT_POLICY: "zero" });
      const dz = (await get("student.dev", "/results", zero)).body.results;
      assert.equal(dz.overall.maximum, 150);
      const dash = (await get("student.anu", "/dashboard")).body.dashboard;
      assert.equal(dash.student.recentResults.length, 2);
      assert.doesNotMatch(JSON.stringify(r), /@|passwordHash|teacherUserId/);
    },
  );

  await t.test("corrections stay hidden until republished", async () => {
    let res = await put("teacher.mira", "/assessments/" + mat.id + "/marks", {
      version: 3,
      entries: [{ studentId: anu, score: 40, absent: false }],
    });
    assert.equal(res.body.assessment.unpublishedChanges, true);
    res = await patch("teacher.mira", "/assessments/" + mat.id, {
      version: 4,
      name: "Unit test 1 (corrected)",
    });
    assert.equal(res.status, 200);
    let r = await results("student.anu");
    assert.equal(
      subject(r, "MAT").assessments[0].score,
      45,
      "still the published mark",
    );
    assert.equal(subject(r, "MAT").assessments[0].name, "Unit test 1");
    res = await post("teacher.mira", "/assessments/" + mat.id + "/publish", {
      version: 5,
    });
    assert.equal(res.body.assessment.published.version, 2);
    r = await results("student.anu");
    assert.equal(subject(r, "MAT").assessments[0].score, 40);
    assert.equal(
      subject(r, "MAT").assessments[0].name,
      "Unit test 1 (corrected)",
    );
    const entry = await AuditLog.findOne({
      operation: "results.republish",
    }).lean();
    assert.deepEqual(entry.changes, [
      { field: "name", from: "Unit test 1", to: "Unit test 1 (corrected)" },
      {
        studentId: anu,
        from: { score: 45, absent: false },
        to: { score: 40, absent: false },
      },
    ]);
    assert.equal(
      await OutboxJob.countDocuments({ type: "results.corrected" }),
      1,
    );
  });

  await t.test("assessment edits keep marks within bounds", async () => {
    let res = await patch("teacher.mira", "/assessments/" + mat.id, {
      version: 6,
      maxMarks: 30,
    });
    assert.equal(res.body.error, "score_out_of_range");
    res = await patch("teacher.mira", "/assessments/" + mat.id, {
      version: 6,
      passMarks: 60,
    });
    assert.equal(res.body.error, "invalid_pass_marks");
    res = await patch("teacher.mira", "/assessments/" + mat.id, {
      version: 6,
      classId: classB,
    });
    assert.equal(res.status, 422);
    res = await patch("teacher.ravi", "/assessments/" + mat.id, {
      version: 6,
      name: "x",
    });
    assert.equal(res.status, 404);
  });

  await t.test(
    "results and report cards are scoped to the family",
    async () => {
      let r = await results("parent.kavi", "?studentId=" + anu);
      assert.equal(r.overall.percentage, 46.7);
      assert.equal(
        (await get("parent.kavi", "/results?studentId=" + tej)).status,
        404,
      );
      r = await results("parent.leela", "?studentId=" + tej);
      assert.deepEqual(r.subjects, []);
      r = await results("student.ila");
      assert.deepEqual(r.subjects, []);
      assert.equal(
        (await get("student.anu", "/results?studentId=" + ila)).status,
        422,
      );
      assert.equal((await get("teacher.mira", "/results")).status, 403);
      assert.equal((await request(app).get("/api/v1/results")).status, 401);
      const report = (
        await get("parent.kavi", "/results/report?studentId=" + anu)
      ).body.report;
      assert.equal(report.student.name, "Anu Shah");
      assert.ok(Date.parse(report.generatedAt));
      assert.equal(report.overall.percentage, 46.7);
      assert.equal(
        (await get("parent.leela", "/results/report?studentId=" + anu)).status,
        404,
      );
      assert.equal((await get("teacher.mira", "/results/report")).status, 403);
      assert.equal(
        (await get("student.anu", "/results/report?x=1")).status,
        422,
      );
    },
  );

  await t.test("only drafts can be deleted", async () => {
    let res = await post("teacher.mira", "/assessments/" + mat.id + "/delete", {
      version: 6,
    });
    assert.equal(res.body.error, "already_published");
    const draft = (
      await post(
        "teacher.mira",
        "/assessments",
        exam({ name: "Quiz", date: "2026-11-27" }),
      )
    ).body.assessment;
    await put("teacher.mira", "/assessments/" + draft.id + "/marks", {
      version: 1,
      entries: [{ studentId: anu, score: 5, absent: false }],
    });
    res = await post("teacher.ravi", "/assessments/" + draft.id + "/delete", {
      version: 2,
    });
    assert.equal(res.status, 404);
    res = await post("teacher.mira", "/assessments/" + draft.id + "/delete", {
      version: 2,
    });
    assert.deepEqual(res.body, { id: draft.id, deleted: true });
    assert.equal(await Mark.countDocuments({ assessmentId: draft.id }), 0);
    assert.ok(await AuditLog.exists({ operation: "assessment.delete" }));
  });

  await t.test("teacher list shows status and entry progress", async () => {
    const list = (await get("teacher.mira", "/assessments")).body.assessments;
    assert.deepEqual(
      list.map((a) => [a.name, a.status, a.entered, a.students]),
      [
        ["Term exam", "published", 2, 2],
        ["Unit test 1 (corrected)", "published", 2, 2],
      ],
    );
    const sciOnly = (await get("teacher.mira", "/assessments?subjectCode=SCI"))
      .body.assessments;
    assert.equal(sciOnly.length, 1);
    assert.equal((await get("teacher.mira", "/assessments?foo=1")).status, 422);
  });
});
