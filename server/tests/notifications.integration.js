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
import { ClassSession } from "../src/models/schedule.js";
import { OutboxJob } from "../src/models/outbox.js";
import {
  EmailDelivery,
  EmailQuota,
  MailerState,
} from "../src/models/notifications.js";
import { Announcement } from "../src/models/messages.js";
import { createEmailService } from "../src/services/email.js";
import { addDays, zoneParts } from "../src/utils/schoolTime.js";

// Mock SMTP transport: records messages; `plan` queues errors for next sends.
function mockTransport() {
  const t = {
    sent: [],
    plan: [],
    verifyError: null,
    async verify() {
      if (t.verifyError) throw t.verifyError;
      return true;
    },
    async sendMail(msg) {
      const next = t.plan.shift();
      if (next) throw next;
      t.sent.push(msg);
      return {
        accepted: [msg.to],
        rejected: [],
        messageId: "<" + t.sent.length + "@mock>",
        response: "250 2.0.0 OK mock",
      };
    },
    close() {},
  };
  return t;
}
const smtpError = (code, responseCode, response) =>
  Object.assign(new Error(response || code), { code, responseCode, response });

test("Gmail SMTP notifications on an isolated replica set", async (t) => {
  const replica = await startReplica();
  t.after(async () => {
    await mongoose.disconnect();
    await replica.stop();
  });
  const base = {
    JWT_ACCESS_SECRET: randomBytes(48).toString("hex"),
    JWT_REFRESH_SECRET: randomBytes(48).toString("hex"),
    NODE_ENV: "test",
    CLIENT_ORIGIN: "http://localhost:5173",
    APP_BASE_URL: "http://localhost:5173",
    MONGODB_URI: replica.getUri("one_step_ahead_demo"),
    BCRYPT_COST: "10",
  };
  const config = parseConfig({
    ...base,
    SMTP_ENABLED: "true",
    SMTP_USER: "school.sender@gmail.com",
    SMTP_PASS: "abcd efgh ijkl mnop",
    SMTP_FROM_EMAIL: "school.sender@gmail.com",
    EMAIL_SEND_GAP_MS: "0",
    EMAIL_RETRY_BASE_SECONDS: "60",
    EMAIL_MAX_ATTEMPTS: "3",
  });
  assert.equal(
    config.SMTP_PASS,
    "abcdefghijklmnop",
    "App Password spaces removed",
  );
  assert.equal(config.SMTP_HOST, "smtp.gmail.com");
  assert.equal(config.SMTP_PORT, 465);
  await connectDatabase(config.MONGODB_URI);
  const password = randomBytes(24).toString("hex");
  await seedSchool(config, password);
  await Promise.all(
    [EmailDelivery, EmailQuota, MailerState, OutboxJob, Announcement].map((m) =>
      m.init(),
    ),
  );
  // Seeded addresses are example.invalid (never deliverable). Give the class
  // routable-looking test addresses; the mock transport sends nothing.
  const addr = (alias) => alias + "@school-mail-test.org";
  for (const u of await User.find())
    await User.updateOne(
      { _id: u._id },
      { email: addr(u.email.split("@")[0]) },
    );

  const transport = mockTransport();
  let offset = 0; // move the email service's clock forward for retries
  const clock = () => new Date(Date.now() + offset);
  const email = createEmailService(config, {
    transport,
    clock,
    sleep: async () => {},
    log: { warn() {}, error() {}, info() {} },
  });
  const app = createApp(config, { email });
  const csrf = { Origin: config.CLIENT_ORIGIN, "X-School-Request": "1" };
  const classA = String((await SchoolClass.findOne({ section: "A" }))._id);
  const today = zoneParts(new Date(), config.SCHOOL_TIMEZONE).date;
  const day = (n) => addDays(today, n);

  const jars = {};
  async function cookie(alias, server = app) {
    const k = alias + (server === app ? "" : ":2");
    if (!jars[k]) {
      const res = await request(server)
        .post("/api/v1/auth/login")
        .set(csrf)
        .send({ email: addr(alias), password });
      assert.equal(res.status, 200, "login " + alias);
      jars[k] = res.headers["set-cookie"]
        .map((l) => l.split(";")[0])
        .join("; ");
    }
    return jars[k];
  }
  const send =
    (method) =>
    async (alias, path, body, server = app) => {
      const agent = request(server);
      return agent[method]("/api/v1" + path)
        .set(csrf)
        .set("Cookie", await cookie(alias, server))
        .send(body);
    };
  const post = send("post");
  const put = send("put");
  const patch = send("patch");
  const get = async (alias, path, server = app) =>
    request(server)
      .get("/api/v1" + path)
      .set("Cookie", await cookie(alias, server));

  /** Run the worker until the outbox and queue are drained; return new messages. */
  async function drain() {
    const before = transport.sent.length;
    await email.dispatchOutbox(100);
    await email.processQueue(100);
    return transport.sent.slice(before);
  }
  const recipients = (msgs) => msgs.map((m) => m.to.split("@")[0]).sort();

  await t.test("SMTP connection verification", async () => {
    assert.equal(email.state(), "ready");
    assert.deepEqual(await email.verify(), { ok: true, code: "ok" });
    transport.verifyError = smtpError(
      "EAUTH",
      535,
      "535-5.7.8 Username and Password not accepted",
    );
    const bad = await email.verify();
    assert.equal(bad.ok, false);
    assert.equal(bad.kind, "auth");
    assert.equal(bad.code, "EAUTH 535 5.7.8");
    assert.ok(!JSON.stringify(bad).includes(config.SMTP_PASS));
    transport.verifyError = null;
    await email.verify();
  });

  let lesson;
  await t.test(
    "new session emails only the class's students and linked parents",
    async () => {
      const res = await post("teacher.mira", "/sessions", {
        classId: classA,
        subjectCode: "MAT",
        topic: "Fractions <b>& ratios</b>",
        description: "",
        date: day(3),
        startTime: "09:00",
        endTime: "09:45",
        repeatWeeks: 0,
      });
      assert.equal(res.status, 201);
      lesson = res.body.sessions?.[0] ?? res.body.session;
      const msgs = await drain();
      // Class 8A: Anu and Dev; Kavi is Anu's parent. Not Ila, Tej or Leela.
      assert.deepEqual(recipients(msgs), [
        "parent.kavi",
        "student.anu",
        "student.dev",
      ]);
      const m = msgs.find((x) => x.to === addr("student.anu"));
      assert.match(m.subject, /^New class: Mathematics/);
      assert.equal(m.from.address, "school.sender@gmail.com");
      assert.equal(m.from.name, "One Step Ahead");
      assert.ok(
        m.html.includes("Fractions &lt;b&gt;&amp; ratios&lt;/b&gt;"),
        "escaped",
      );
      assert.ok(!m.html.includes("<b>& ratios"), "no raw HTML from the topic");
      assert.ok(m.html.includes("cid:logo@onestepahead"));
      assert.equal(m.attachments[0].cid, "logo@onestepahead");
      assert.ok(m.html.includes("http://localhost:5173/workspace/sessions"));
      assert.match(
        m.text,
        /View details: http:\/\/localhost:5173\/workspace\/sessions/,
      );
      assert.match(m.text, /9:00 AM – 9:45 AM/);
      assert.ok(
        !m.html.includes("@school-mail-test.org"),
        "no other addresses",
      );
      const rows = await EmailDelivery.find({
        event: "session.created",
      }).lean();
      assert.equal(rows.length, 3);
      assert.ok(rows.every((r) => r.status === "accepted" && r.attempts === 1));
      assert.equal(
        (await OutboxJob.findOne({ type: "session.created" })).status,
        "done",
      );
    },
  );

  await t.test("duplicate notifications are prevented", async () => {
    // Re-open the same outbox job: same idempotency keys, no new email.
    await OutboxJob.updateMany(
      { type: "session.created" },
      { status: "pending" },
    );
    assert.equal((await drain()).length, 0);
    assert.equal(
      await EmailDelivery.countDocuments({ event: "session.created" }),
      3,
    );
  });

  await t.test("reschedule and cancel notify; plain edits don't", async () => {
    const id = lesson.id;
    let res = await patch("teacher.mira", "/sessions/" + id, {
      version: 1,
      topic: "Fractions",
    });
    assert.equal(res.status, 200);
    assert.equal((await drain()).length, 0, "topic change: no email");
    res = await patch("teacher.mira", "/sessions/" + id, {
      version: 2,
      startTime: "10:00",
      endTime: "10:45",
    });
    assert.equal(res.status, 200);
    let msgs = await drain();
    assert.equal(msgs.length, 3);
    assert.match(msgs[0].subject, /^Class moved/);
    assert.match(msgs[0].text, /New time: 10:00 AM – 10:45 AM/);
    assert.match(msgs[0].text, /Was: .*9:00 AM – 9:45 AM/);
    res = await post("teacher.mira", "/sessions/" + id + "/cancel", {
      version: 3,
      reason: "Teacher training",
    });
    assert.equal(res.status, 200);
    msgs = await drain();
    assert.equal(msgs.length, 3);
    assert.match(msgs[0].subject, /^Class cancelled/);
    assert.match(msgs[0].text, /Reason: Teacher training/);
  });

  await t.test(
    "a weekly series sends one email, not one per week",
    async () => {
      const res = await post("teacher.mira", "/sessions", {
        classId: classA,
        subjectCode: "SCI",
        topic: "Plants",
        description: "",
        date: day(5),
        startTime: "11:00",
        endTime: "11:45",
        repeatWeeks: 3,
      });
      assert.equal(res.status, 201);
      const msgs = await drain();
      assert.equal(msgs.length, 3);
      assert.match(msgs[0].text, /\(4 classes\)/);
    },
  );

  await t.test("notification preferences are honoured", async () => {
    let res = await patch("student.dev", "/profile", {
      emailPreferences: { homework: false },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.profile.emailPreferences.homework, false);
    assert.equal(res.body.profile.emailPreferences.sessions, true);
    assert.equal(res.body.profile.emailDelivery, "ready");
    res = await patch("student.dev", "/profile", {
      emailPreferences: { unknown: true },
    });
    assert.equal(res.status, 422);
    res = await post("teacher.mira", "/homework", {
      classId: classA,
      subjectCode: "MAT",
      title: "Exercise 4.2",
      dueDate: day(6),
    });
    assert.equal(res.status, 201);
    const msgs = await drain();
    assert.deepEqual(recipients(msgs), ["parent.kavi", "student.anu"]);
    assert.match(msgs[0].subject, /^New homework: Mathematics – Exercise 4.2/);
    const skipped = await EmailDelivery.findOne({
      event: "homework.created",
      to: addr("student.dev"),
    }).lean();
    assert.equal(skipped.status, "skipped");
    assert.equal(skipped.reason, "preference_off");
    assert.equal(skipped.html, undefined);
    // Master switch off: nothing optional.
    await patch("parent.kavi", "/profile", { emailUpdates: false });
    const hw = res.body.homework;
    res = await patch("teacher.mira", "/homework/" + hw.id, {
      version: hw.version,
      title: "Exercise 4.3",
    });
    assert.equal(res.status, 200);
    assert.deepEqual(recipients(await drain()), ["student.anu"]);
    await patch("parent.kavi", "/profile", { emailUpdates: true });
    await patch("student.dev", "/profile", {
      emailPreferences: { homework: true },
    });
  });

  await t.test(
    "absence emails the student and linked parent only",
    async () => {
      const anu = String(
        (
          await Student.findOne({
            userId: (await User.findOne({ email: addr("student.anu") }))._id,
          })
        )._id,
      );
      const roster = await get(
        "teacher.mira",
        "/attendance/roster?classId=" + classA + "&date=" + day(-1),
      );
      assert.equal(roster.status, 200);
      if (!roster.body.roster.editable) return; // holiday: nothing to mark
      const res = await put("teacher.mira", "/attendance/roster", {
        classId: classA,
        date: day(-1),
        entries: roster.body.roster.students.map((s) => ({
          studentId: s.id,
          status: s.id === anu ? "absent" : "present",
          version: s.version ?? 0,
        })),
      });
      assert.equal(res.status, 200);
      const msgs = await drain();
      assert.deepEqual(recipients(msgs), ["parent.kavi", "student.anu"]);
      const parent = msgs.find((m) => m.to === addr("parent.kavi"));
      assert.match(parent.subject, /^Anu .* was marked absent/);
    },
  );

  await t.test(
    "published results email says results are ready, no marks",
    async () => {
      const roster = (await Student.find({ classId: classA }).lean()).map((s) =>
        String(s._id),
      );
      let res = await post("teacher.mira", "/assessments", {
        classId: classA,
        subjectCode: "MAT",
        category: "unit_test",
        name: "Unit test 9",
        date: day(-2),
        maxMarks: 50,
        passMarks: 20,
      });
      assert.equal(res.status, 201);
      const a = res.body.assessment;
      res = await put("teacher.mira", "/assessments/" + a.id + "/marks", {
        version: a.version,
        entries: roster.map((id) => ({
          studentId: id,
          score: 37,
          absent: false,
        })),
      });
      assert.equal(res.status, 200);
      res = await post("teacher.mira", "/assessments/" + a.id + "/publish", {
        version: res.body.assessment.version,
      });
      assert.equal(res.status, 200);
      const msgs = await drain();
      assert.equal(msgs.length, 3);
      assert.match(
        msgs[0].subject,
        /^Results published: Mathematics – Unit test 9/,
      );
      assert.ok(
        // No score anywhere ("#1f2937" is a brand colour, hence the boundaries).
        msgs.every((m) => !/\b37\b/.test(m.text) && !/>\s*37\b/.test(m.html)),
      );
    },
  );

  await t.test(
    "important teacher messages are emailed; others aren't",
    async () => {
      const msg = (over = {}) => ({
        classId: classA,
        subjectCode: "MAT",
        title: "Trip forms",
        body: "Please return the form <by Friday>.\nThanks!",
        ...over,
      });
      let res = await post("teacher.mira", "/announcements", msg());
      assert.equal(res.status, 201);
      assert.equal(res.body.emailDelivery, "ready");
      assert.equal((await drain()).length, 0);
      res = await post(
        "teacher.mira",
        "/announcements",
        msg({ important: true, audience: "parents" }),
      );
      assert.equal(res.status, 201);
      const msgs = await drain();
      assert.deepEqual(recipients(msgs), ["parent.kavi"]);
      assert.match(msgs[0].subject, /^Important: Trip forms/);
      assert.ok(msgs[0].html.includes("&lt;by Friday&gt;.<br>Thanks!"));
      // Record-level authorization for messages.
      assert.equal(
        (await post("teacher.ravi", "/announcements", msg())).status,
        404,
      );
      assert.equal(
        (await post("student.anu", "/announcements", msg())).status,
        403,
      );
      assert.equal(
        (await post("teacher.mira", "/announcements", msg({ extra: 1 })))
          .status,
        422,
      );
      const seen = async (alias) =>
        (await get(alias, "/announcements")).body.announcements.map(
          (a) => a.audience,
        );
      assert.deepEqual(await seen("student.anu"), ["everyone"]);
      assert.deepEqual(await seen("parent.kavi"), ["parents", "everyone"]);
      assert.deepEqual(await seen("parent.leela"), []);
      assert.deepEqual(await seen("student.ila"), []);
    },
  );

  await t.test(
    "temporary failures retry with backoff, then succeed",
    async () => {
      await EmailDelivery.create({
        key: "test:retry",
        category: "messages",
        event: "test",
        userId: new mongoose.Types.ObjectId(),
        to: addr("retry"),
        subject: "Retry",
        text: "t",
        html: "<p>t</p>",
      });
      transport.plan.push(smtpError("ETIMEDOUT"));
      assert.deepEqual(await email.processQueue(), ["retrying"]);
      let d = await EmailDelivery.findOne({ key: "test:retry" }).lean();
      assert.equal(d.status, "retrying");
      assert.equal(d.attempts, 1);
      const wait = d.nextAttemptAt - clock();
      assert.ok(wait > 40000 && wait < 80000, "about one base delay");
      assert.deepEqual(await email.processQueue(), [], "not due yet");
      offset += 90000;
      transport.plan.push(smtpError("ECONNECTION"));
      assert.deepEqual(await email.processQueue(), ["retrying"]);
      d = await EmailDelivery.findOne({ key: "test:retry" }).lean();
      assert.ok(d.nextAttemptAt - clock() > 90000, "backoff doubles");
      offset += 300000;
      assert.deepEqual(await email.processQueue(), ["accepted"]);
      d = await EmailDelivery.findOne({ key: "test:retry" }).lean();
      assert.equal(d.attempts, 3);
      assert.deepEqual(
        d.log.map((l) => l.status),
        ["retrying", "retrying", "accepted"],
      );
    },
  );

  await t.test(
    "permanent failures and attempt limits stop retries",
    async () => {
      const mk = (key) =>
        EmailDelivery.create({
          key,
          category: "messages",
          event: "test",
          userId: new mongoose.Types.ObjectId(),
          to: addr(key.replace(":", "-")),
          subject: "x",
          text: "t",
          html: "t",
        });
      await mk("test:bad");
      transport.plan.push(
        smtpError(
          "EENVELOPE",
          550,
          "550 5.1.1 The email account does not exist",
        ),
      );
      assert.deepEqual(await email.processQueue(), ["failed"]);
      const bad = await EmailDelivery.findOne({ key: "test:bad" }).lean();
      assert.equal(bad.reason, "permanent_error");
      assert.equal(bad.log.at(-1).code, "EENVELOPE 550 5.1.1");
      await mk("test:max");
      for (let i = 0; i < 3; i++) {
        transport.plan.push(smtpError("ESOCKET"));
        await email.processQueue();
        offset += 7 * 3600 * 1000;
      }
      const max = await EmailDelivery.findOne({ key: "test:max" }).lean();
      assert.equal(max.status, "failed");
      assert.equal(max.reason, "max_attempts");
      assert.equal(max.attempts, 3);
    },
  );

  await t.test(
    "Gmail rate limits and bad credentials pause the sender",
    async () => {
      await EmailDelivery.create({
        key: "test:rate",
        category: "messages",
        event: "test",
        userId: new mongoose.Types.ObjectId(),
        to: addr("rate"),
        subject: "x",
        text: "t",
        html: "t",
      });
      transport.plan.push(
        smtpError(
          "EMESSAGE",
          550,
          "550 5.4.5 Daily user sending limit exceeded",
        ),
      );
      assert.deepEqual(await email.processQueue(), ["paused"]);
      let state = await MailerState.findById("smtp").lean();
      assert.equal(state.reason, "gmail_rate_limited");
      assert.ok(state.pausedUntil - clock() > 5 * 3600 * 1000);
      const d = await EmailDelivery.findOne({ key: "test:rate" }).lean();
      assert.equal(d.status, "retrying", "kept, not failed");
      assert.deepEqual(await email.processQueue(), [], "paused");
      const status = await email.status();
      assert.equal(status.paused, true);
      offset += 7 * 3600 * 1000;
      transport.plan.push(smtpError("EAUTH", 535, "535-5.7.8 BadCredentials"));
      assert.deepEqual(await email.processQueue(), ["paused"]);
      state = await MailerState.findById("smtp").lean();
      assert.equal(state.reason, "smtp_auth_failed");
      offset += 31 * 60 * 1000;
      assert.deepEqual(await email.processQueue(), ["accepted"]);
    },
  );

  await t.test(
    "daily quota is enforced across the rolling 24 hours",
    async () => {
      const used = await EmailQuota.countDocuments({
        at: { $gt: new Date(clock() - 86400000) },
      });
      const tight = createEmailService(
        { ...config, EMAIL_DAILY_LIMIT: used + 2, EMAIL_SECURITY_RESERVE: 0 },
        {
          transport,
          clock,
          sleep: async () => {},
          log: { warn() {}, error() {} },
        },
      );
      for (const n of [1, 2, 3])
        await EmailDelivery.create({
          key: "test:quota:" + n,
          category: "messages",
          event: "test",
          userId: new mongoose.Types.ObjectId(),
          to: addr("quota" + n),
          subject: "x",
          text: "t",
          html: "t",
          nextAttemptAt: new Date(clock() - 3000 + n),
        });
      assert.deepEqual(await tight.processQueue(), [
        "accepted",
        "accepted",
        "quota",
      ]);
      const waiting = await EmailDelivery.findOne({
        key: "test:quota:3",
      }).lean();
      assert.equal(waiting.status, "pending");
      assert.equal(waiting.log.at(-1).code, "app_daily_limit");
      assert.ok(waiting.nextAttemptAt > clock());
      assert.deepEqual(await tight.processQueue(), []);
      const s = await tight.status();
      assert.equal(s.quota.used, used + 2);
      // Gmail accepted ≠ delivered: no "delivered" state anywhere.
      assert.equal(
        await EmailDelivery.countDocuments({ status: "delivered" }),
        0,
      );
      // Push the waiting email out of the way of later tests.
      await EmailDelivery.deleteOne({ key: "test:quota:3" });
    },
  );

  await t.test(
    "scheduled reminders run once per session and homework",
    async () => {
      offset = 0;
      // Clear the pause left by the earlier tests' moved clock.
      await MailerState.deleteMany({});
      const mira = await User.findOne({ email: addr("teacher.mira") });
      const startsAt = new Date(Date.now() + 6 * 3600 * 1000);
      const parts = zoneParts(startsAt, config.SCHOOL_TIMEZONE);
      const [s] = await ClassSession.insertMany([
        {
          classId: classA,
          subjectCode: "MAT",
          teacherUserId: mira._id,
          topic: "Revision",
          date: parts.date,
          startTime: "09:00",
          endTime: "09:45",
          startsAt,
          endsAt: new Date(startsAt.getTime() + 45 * 60000),
        },
      ]);
      // Created a week ago, so families have not just been told about it.
      await ClassSession.collection.updateOne(
        { _id: s._id },
        { $set: { updatedAt: new Date(Date.now() - 7 * 86400000) } },
      );
      // Homework due in 6 hours; Anu has finished it, Dev hasn't.
      let res = await post("teacher.mira", "/homework", {
        classId: classA,
        subjectCode: "SCI",
        title: "Leaf diagram",
        dueDate: day(10),
      });
      const hw = res.body.homework;
      await drain();
      const { Homework } = await import("../src/models/homework.js");
      await Homework.collection.updateOne(
        { _id: new mongoose.Types.ObjectId(hw.id) },
        {
          $set: {
            dueAt: startsAt,
            updatedAt: new Date(Date.now() - 7 * 86400000),
          },
        },
      );
      res = await put("student.anu", "/homework/" + hw.id + "/progress", {
        status: "completed",
        version: 1,
      });
      assert.equal(res.status, 200);
      await drain();
      await email.scanReminders();
      const msgs = await drain();
      const sessionReminders = msgs.filter((m) => /^Reminder:/.test(m.subject));
      const homeworkReminders = msgs.filter((m) =>
        /^Homework due soon/.test(m.subject),
      );
      assert.deepEqual(recipients(sessionReminders), [
        "parent.kavi",
        "student.anu",
        "student.dev",
      ]);
      assert.deepEqual(
        recipients(homeworkReminders),
        ["student.dev"],
        "only unfinished work",
      );
      await email.scanReminders();
      assert.equal((await drain()).length, 0, "no duplicate reminders");
    },
  );

  await t.test(
    "password reset email is sent securely, regardless of preferences",
    async () => {
      await patch("parent.leela", "/profile", { emailUpdates: false });
      const before = transport.sent.length;
      let res = await request(app)
        .post("/api/v1/auth/forgot-password")
        .set(csrf)
        .send({ email: addr("parent.leela") });
      assert.equal(res.status, 202);
      for (let i = 0; i < 50 && transport.sent.length === before; i++)
        await new Promise((r) => setTimeout(r, 20));
      const m = transport.sent.at(-1);
      assert.equal(m.to, addr("parent.leela"));
      assert.equal(m.subject, "Reset your One Step Ahead password");
      const token = m.text.match(/reset-password#([A-Za-z0-9_-]{43})/)?.[1];
      assert.ok(token, "link carries the token in the fragment");
      // Wait for the delivery log row to settle.
      let row;
      for (let i = 0; i < 50; i++) {
        row = await EmailDelivery.findOne({ category: "security" }).lean();
        if (row?.status === "accepted") break;
        await new Promise((r) => setTimeout(r, 20));
      }
      assert.equal(row.status, "accepted");
      assert.equal(row.html, undefined, "reset link never stored");
      assert.equal(row.text, undefined);
      assert.ok(!JSON.stringify(row).includes(token));
      // The link works once.
      res = await request(app)
        .post("/api/v1/auth/reset-password")
        .set(csrf)
        .send({ token, password: "a new long password" });
      assert.equal(res.status, 204);
      // Unknown address: same answer, no email.
      const count = transport.sent.length;
      res = await request(app)
        .post("/api/v1/auth/forgot-password")
        .set(csrf)
        .send({ email: "nobody@school-mail-test.org" });
      assert.equal(res.status, 202);
      await new Promise((r) => setTimeout(r, 100));
      assert.equal(transport.sent.length, count);
    },
  );

  await t.test("teachers see sender status without addresses", async () => {
    const res = await get("teacher.mira", "/email/status");
    assert.equal(res.status, 200);
    assert.equal(res.body.email.state, "ready");
    assert.equal(res.body.email.quota.limit, 400);
    assert.ok(!JSON.stringify(res.body).includes("@"));
    assert.equal((await get("student.anu", "/email/status")).status, 403);
    assert.equal((await get("parent.kavi", "/email/status")).status, 403);
  });

  await t.test(
    "in-app notifications: own inbox, read state, preferences",
    async () => {
      // Every event so far reached Anu's bell, newest first.
      let res = await get("student.anu", "/notifications");
      assert.equal(res.status, 200);
      const list = res.body.notifications;
      assert.ok(list.length >= 8);
      assert.equal(res.body.unread, list.length);
      assert.ok(list.some((n) => /^New class: Mathematics/.test(n.title)));
      assert.ok(list.some((n) => /^Results published/.test(n.title)));
      assert.ok(list.every((n) => /^\/workspace\/[a-z]+$/.test(n.link)));
      assert.ok(!JSON.stringify(res.body).includes("@"), "no addresses");
      // Dev turned homework email off earlier, but still got the bell entry.
      const devList = (await get("student.dev", "/notifications")).body
        .notifications;
      assert.ok(devList.some((n) => /^New homework/.test(n.title)));
      // A parents-only message reached Kavi but not the students.
      assert.ok(!list.some((n) => /^Important: Trip forms/.test(n.title)));
      const kavi = (await get("parent.kavi", "/notifications")).body
        .notifications;
      assert.ok(kavi.some((n) => /^Important: Trip forms/.test(n.title)));
      // Teachers and families of other classes see nothing of 8A.
      assert.equal(
        (await get("teacher.mira", "/notifications")).body.notifications.length,
        0,
      );
      assert.equal(
        (await get("student.ila", "/notifications")).body.notifications.length,
        0,
      );

      // Mark one read (twice is harmless); unread drops by one.
      const first = list[0];
      res = await post(
        "student.anu",
        "/notifications/" + first.id + "/read",
        {},
      );
      assert.equal(res.status, 200);
      assert.equal(res.body.notification.read, true);
      assert.equal(res.body.unread, list.length - 1);
      res = await post(
        "student.anu",
        "/notifications/" + first.id + "/read",
        {},
      );
      assert.equal(res.body.unread, list.length - 1);
      res = await get("student.anu", "/notifications?status=unread");
      assert.equal(res.body.notifications.length, list.length - 1);
      // Someone else's notification is not found; bad input is rejected.
      assert.equal(
        (
          await post(
            "parent.kavi",
            "/notifications/" + list[1].id + "/read",
            {},
          )
        ).status,
        404,
      );
      assert.equal(
        (await post("student.anu", "/notifications/nope/read", {})).status,
        422,
      );
      assert.equal(
        (await get("student.anu", "/notifications?status=bogus")).status,
        422,
      );
      assert.equal(
        (await get("student.anu", "/notifications?x=1")).status,
        422,
      );
      assert.equal(
        (await request(app).get("/api/v1/notifications")).status,
        401,
      );
      const noCsrf = await request(app)
        .post("/api/v1/notifications/read-all")
        .set("Cookie", await cookie("student.anu"));
      assert.equal(noCsrf.status, 403);
      // Mark all read.
      res = await post("student.anu", "/notifications/read-all", {});
      assert.equal(res.status, 200);
      assert.equal((await get("student.anu", "/notifications")).body.unread, 0);
      assert.ok(list.length > 1);
      // Kavi's notifications are untouched by Anu's read-all.
      assert.ok((await get("parent.kavi", "/notifications")).body.unread > 0);

      // In-app updates off: no new bell entries for Dev.
      res = await patch("student.dev", "/profile", { inAppUpdates: false });
      assert.equal(res.body.profile.inAppUpdates, false);
      const before = (await get("student.dev", "/notifications")).body
        .notifications.length;
      res = await post("teacher.mira", "/homework", {
        classId: classA,
        subjectCode: "MAT",
        title: "Bell check",
        dueDate: day(9),
      });
      assert.equal(res.status, 201);
      await drain();
      assert.equal(
        (await get("student.dev", "/notifications")).body.notifications.length,
        before,
      );
      assert.ok(
        (await get("student.anu", "/notifications")).body.notifications.some(
          (n) => n.title === "New homework: Mathematics – Bell check",
        ),
      );
      // Re-running the job adds no duplicate bell entry.
      await OutboxJob.updateMany(
        { type: "homework.created" },
        { status: "pending" },
      );
      await drain();
      const titles = (
        await get("student.anu", "/notifications")
      ).body.notifications.filter(
        (n) => n.title === "New homework: Mathematics – Bell check",
      );
      assert.equal(titles.length, 1);
      await patch("student.dev", "/profile", { inAppUpdates: true });
    },
  );

  await t.test("the app keeps working when SMTP is unavailable", async () => {
    for (const [env, state] of [
      [{}, "disabled"],
      [{ SMTP_ENABLED: "true" }, "unavailable"],
    ]) {
      const cfg = parseConfig({ ...base, ...env });
      const off = createEmailService(cfg, { log: { warn() {}, error() {} } });
      assert.equal(off.state(), state);
      assert.equal((await off.verify()).ok, false);
      const offApp = createApp(cfg, { email: off });
      for (const k of Object.keys(jars)) if (k.endsWith(":2")) delete jars[k];
      const res = await post(
        "teacher.mira",
        "/homework",
        {
          classId: classA,
          subjectCode: "MAT",
          title: "Offline " + state,
          dueDate: day(8),
        },
        offApp,
      );
      assert.equal(res.status, 201, "academic record saved");
      await off.dispatchOutbox(100);
      assert.deepEqual(await off.processQueue(), []);
      const rows = await EmailDelivery.find({
        event: "homework.created",
        sourceJobId: (
          await OutboxJob.findOne({ entityId: res.body.homework.id })
        )._id,
      }).lean();
      assert.ok(rows.length >= 3);
      assert.ok(
        rows.every(
          (r) => r.status === "skipped" && r.reason === "email_" + state,
        ),
      );
      // The bell still works without SMTP.
      const bell = await get("student.anu", "/notifications", offApp);
      assert.ok(
        bell.body.notifications.some((n) =>
          n.title.endsWith("Offline " + state),
        ),
      );
      const forgot = await request(offApp)
        .post("/api/v1/auth/forgot-password")
        .set(csrf)
        .send({ email: addr("student.anu") });
      assert.equal(forgot.status, 503);
      assert.equal(forgot.body.error, "reset_delivery_unavailable");
      const profile = await get("student.anu", "/profile", offApp);
      assert.equal(profile.body.profile.emailDelivery, state);
      const status = await get("teacher.mira", "/email/status", offApp);
      assert.equal(status.body.email.state, state);
      if (state === "unavailable")
        assert.equal(status.body.email.reason, "missing_credentials");
    }
  });
});
