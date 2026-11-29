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
import { SchoolClass, User } from "../src/models/school.js";
import { OutboxJob } from "../src/models/outbox.js";
import { AuditLog } from "../src/models/security.js";
import { Notification } from "../src/models/notifications.js";
import {
  ExternalMapping,
  GoogleConnection,
  OAuthState,
} from "../src/models/google.js";
import { createEmailService } from "../src/services/email.js";
import { eventIdFor, googleService } from "../src/services/google.js";
import { tokenCipher } from "../src/utils/tokenCipher.js";
import { addDays, zoneParts } from "../src/utils/schoolTime.js";
import { fakeGoogle, googleError } from "./fakeGoogle.js";

const quiet = { warn() {}, error() {}, info() {} };

test("Google Calendar and Tasks (fake Google) on an isolated replica set", async (t) => {
  const replica = await startReplica();
  t.after(async () => {
    await mongoose.disconnect();
    await replica.stop();
  });
  const key = randomBytes(32).toString("base64");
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
    GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "test-secret-value",
    GOOGLE_REDIRECT_URI: "http://localhost:4000/api/v1/google/callback",
    TOKEN_ENCRYPTION_KEY: key,
  });
  await connectDatabase(config.MONGODB_URI);
  const password = randomBytes(24).toString("hex");
  await seedSchool(config, password);
  await Promise.all(
    [
      GoogleConnection,
      OAuthState,
      ExternalMapping,
      OutboxJob,
      Notification,
    ].map((m) => m.init()),
  );

  const fake = fakeGoogle();
  let offset = 0;
  const clock = () => new Date(Date.now() + offset);
  const google = googleService(config, { adapter: fake, clock, log: quiet });
  const email = createEmailService(config, {
    jobHooks: [google.enqueueForJob],
    log: quiet,
  });
  const app = createApp(config, { email, google });
  const csrf = { Origin: config.CLIENT_ORIGIN, "X-School-Request": "1" };
  const classA = String((await SchoolClass.findOne({ section: "A" }))._id);
  const today = zoneParts(new Date(), config.SCHOOL_TIMEZONE).date;
  const day = (n) => addDays(today, n);
  const cipher = tokenCipher(key);

  const jars = {};
  async function login(alias) {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ email: alias + "@example.invalid", password });
    assert.equal(res.status, 200, "login " + alias);
    jars[alias] = res.headers["set-cookie"]
      .map((l) => l.split(";")[0])
      .join("; ");
    return jars[alias];
  }
  const cookie = async (alias) => jars[alias] || login(alias);
  const send = (method) => async (alias, path, body) => {
    const agent = request(app);
    return agent[method]("/api/v1" + path)
      .set(csrf)
      .set("Cookie", await cookie(alias))
      .send(body);
  };
  const post = send("post");
  const put = send("put");
  const patch = send("patch");
  const get = async (alias, path) =>
    request(app)
      .get("/api/v1" + path)
      .set("Cookie", await cookie(alias));
  const userId = async (alias) =>
    (await User.findOne({ email: alias + "@example.invalid" }))._id;

  /** Start OAuth; returns the state and the browser's OAuth cookie. */
  async function begin(alias) {
    const res = await post(alias, "/integrations/google/authorize", {});
    assert.equal(res.status, 200);
    const url = new URL(res.body.url);
    const oauthCookie = res.headers["set-cookie"].find((c) =>
      c.startsWith("osa_google_oauth="),
    );
    assert.match(oauthCookie, /HttpOnly/i);
    assert.match(oauthCookie, /SameSite=Lax/i);
    return {
      state: url.searchParams.get("state"),
      scope: url.searchParams.get("scope"),
      nonceCookie: oauthCookie.split(";")[0],
    };
  }
  const finish = (query, nonceCookie) => {
    const r = request(app).get("/api/v1/google/callback").query(query);
    return nonceCookie ? r.set("Cookie", nonceCookie) : r;
  };
  const result = (res) => {
    assert.equal(res.status, 303);
    return new URL(res.headers.location).searchParams.get("google");
  };
  const grantFor = (alias, services) => ({
    refreshToken: "refresh-" + alias,
    accessToken: "access-" + alias,
    expiry: Date.now() + 3600 * 1000,
    scopes: [
      "openid",
      "https://www.googleapis.com/auth/userinfo.email",
      ...(services.includes("calendar")
        ? ["https://www.googleapis.com/auth/calendar.app.created"]
        : []),
      ...(services.includes("tasks")
        ? ["https://www.googleapis.com/auth/tasks"]
        : []),
    ],
    email: alias + "@gmail.test",
  });
  async function connect(alias, services) {
    const { state, nonceCookie } = await begin(alias);
    fake.grant = grantFor(alias, services);
    return result(
      await finish({ state, code: "good-code", scope: "x" }, nonceCookie),
    );
  }
  async function drain() {
    await email.dispatchOutbox(200);
    for (let i = 0; i < 10; i++) {
      const r = await google.processPending(200);
      if (!r.synced && !r.retry && !r.failed) break;
    }
  }
  const conn = async (alias) =>
    GoogleConnection.findOne({ userId: await userId(alias) })
      .select("+refreshToken +accessToken")
      .lean();
  const eventsOf = async (alias) => {
    const c = await conn(alias);
    return c?.calendarId
      ? [...(fake.calendars.get(c.calendarId)?.values() || [])]
      : [];
  };
  const tasksOf = async (alias) => {
    const c = await conn(alias);
    return c?.taskListId ? fake.tasksIn(c.taskListId) : [];
  };

  // School records that exist before anyone connects (picked up by backfill).
  let session = (
    await post("teacher.mira", "/sessions", {
      classId: classA,
      subjectCode: "MAT",
      topic: "Fractions",
      date: day(3),
      startTime: "09:00",
      endTime: "09:45",
      repeatWeeks: 0,
    })
  ).body.sessions[0];
  let hw = (
    await post("teacher.mira", "/homework", {
      classId: classA,
      subjectCode: "MAT",
      title: "Exercise 4.2",
      description: "Questions 1 to 10",
      dueDate: day(4),
      dueTime: "17:00",
    })
  ).body.homework;
  await drain();

  await t.test(
    "only students and parents; off when not configured",
    async () => {
      assert.equal(
        (await get("teacher.mira", "/integrations/google/status")).status,
        403,
      );
      assert.equal(
        (await post("teacher.mira", "/integrations/google/authorize", {}))
          .status,
        403,
      );
      assert.deepEqual(
        (await get("student.anu", "/integrations/google/status")).body.google,
        {
          available: true,
          connected: false,
        },
      );
      const offApp = createApp(parseConfig(base));
      const offCookie = (
        await request(offApp)
          .post("/api/v1/auth/login")
          .set(csrf)
          .send({ email: "student.dev@example.invalid", password })
      ).headers["set-cookie"]
        .map((l) => l.split(";")[0])
        .join("; ");
      const s = await request(offApp)
        .get("/api/v1/integrations/google/status")
        .set("Cookie", offCookie);
      assert.deepEqual(s.body.google, { available: false, connected: false });
      const a = await request(offApp)
        .post("/api/v1/integrations/google/authorize")
        .set(csrf)
        .set("Cookie", offCookie);
      assert.equal(a.status, 503);
      assert.equal(a.body.error, "google_unavailable");
      // CSRF and auth still apply.
      assert.equal(
        (
          await request(app)
            .post("/api/v1/integrations/google/authorize")
            .set(csrf)
        ).status,
        401,
      );
      const noCsrf = await request(app)
        .post("/api/v1/integrations/google/authorize")
        .set("Cookie", await cookie("student.anu"));
      assert.equal(noCsrf.status, 403);
    },
  );

  await t.test(
    "OAuth state is single-use and bound to user, session and browser",
    async () => {
      // Least privilege: parents aren't asked for Tasks.
      const parent = await begin("parent.kavi");
      assert.ok(parent.scope.includes("calendar.app.created"));
      assert.ok(!parent.scope.includes("auth/tasks"));
      const student = await begin("student.anu");
      assert.ok(student.scope.includes("auth/tasks"));
      // The state is stored hashed, with an encrypted PKCE verifier.
      const stored = await OAuthState.findOne().lean();
      assert.notEqual(stored.stateHash, student.state);
      assert.match(stored.codeVerifier, /^v1\./);

      fake.grant = grantFor("student.anu", ["calendar", "tasks"]);
      // Missing or wrong browser cookie: refused, and the state is used up.
      assert.equal(
        result(await finish({ state: student.state, code: "good-code" })),
        "invalid",
      );
      assert.equal(
        result(
          await finish(
            { state: student.state, code: "good-code" },
            student.nonceCookie,
          ),
        ),
        "expired",
      );
      const other = await begin("student.anu");
      assert.equal(
        result(
          await finish(
            { state: other.state, code: "good-code" },
            parent.nonceCookie,
          ),
        ),
        "invalid",
      );
      // Unknown state, expired state, denied consent, bad code.
      assert.equal(
        result(await finish({ state: "nope", code: "good-code" })),
        "expired",
      );
      const old = await begin("student.anu");
      await OAuthState.updateMany(
        {},
        { $set: { expiresAt: new Date(Date.now() - 1000) } },
      );
      assert.equal(
        result(
          await finish(
            { state: old.state, code: "good-code" },
            old.nonceCookie,
          ),
        ),
        "expired",
      );
      const denied = await begin("student.anu");
      assert.equal(
        result(
          await finish(
            { state: denied.state, error: "access_denied" },
            denied.nonceCookie,
          ),
        ),
        "denied",
      );
      const bad = await begin("student.anu");
      assert.equal(
        result(
          await finish(
            { state: bad.state, code: "stolen-code" },
            bad.nonceCookie,
          ),
        ),
        "failed",
      );
      // Signed out between starting and finishing: refused.
      const dev = await begin("student.dev");
      await request(app)
        .post("/api/v1/auth/logout")
        .set(csrf)
        .set("Cookie", jars["student.dev"]);
      delete jars["student.dev"];
      fake.grant = grantFor("student.dev", ["calendar", "tasks"]);
      assert.equal(
        result(
          await finish(
            { state: dev.state, code: "good-code" },
            dev.nonceCookie,
          ),
        ),
        "signed_out",
      );
      // Unticking Calendar and Tasks on Google's screen: nothing to do, access revoked.
      const partial = await begin("student.dev");
      fake.grant = grantFor("student.dev", []);
      assert.equal(
        result(
          await finish(
            { state: partial.state, code: "good-code" },
            partial.nonceCookie,
          ),
        ),
        "no_access",
      );
      assert.ok(fake.revoked.includes("refresh-student.dev"));
      assert.equal(await GoogleConnection.countDocuments(), 0);
      // The PKCE verifier from authorize reached the code exchange.
      assert.match(fake.exchanges.at(-1).codeVerifier, /^verifier-/);
    },
  );

  await t.test(
    "connecting stores encrypted tokens and copies existing records",
    async () => {
      assert.equal(
        await connect("student.anu", ["calendar", "tasks"]),
        "connected",
      );
      assert.equal(await connect("parent.kavi", ["calendar"]), "connected");
      assert.equal(await connect("parent.leela", ["calendar"]), "connected"); // 8B parent
      const c = await conn("student.anu");
      assert.match(c.refreshToken, /^v1\./);
      assert.ok(
        !JSON.stringify(c).includes("refresh-student.anu"),
        "never stored in clear",
      );
      assert.equal(cipher.decrypt(c.refreshToken), "refresh-student.anu");
      const status = (await get("student.anu", "/integrations/google/status"))
        .body.google;
      assert.equal(status.connected, true);
      assert.equal(status.googleEmail, "student.anu@gmail.test");
      assert.deepEqual(status.services, { calendar: true, tasks: true });
      assert.equal(status.sync.pending, 2);
      assert.ok(
        !/refresh-|access-|v1\./.test(JSON.stringify(status)),
        "no tokens in API",
      );
      await drain();
      // One event per person in their own "One Step Ahead" calendar.
      const [event] = await eventsOf("student.anu");
      assert.equal(event.id, eventIdFor(session.id));
      assert.equal(event.summary, "Mathematics – Fractions");
      assert.equal(event.start.timeZone, "Asia/Kolkata");
      assert.equal(
        event.start.dateTime,
        new Date(session.startsAt).toISOString(),
      );
      assert.deepEqual(event.reminders, { useDefault: true });
      assert.match(event.description, /Class 8 A · Mathematics/);
      assert.ok(
        !/@|Anu|Dev/.test(event.description),
        "no addresses or child names",
      );
      assert.equal(fake.lastCalendarBody.summary, "One Step Ahead");
      assert.equal((await eventsOf("parent.kavi")).length, 1);
      assert.equal(
        (await eventsOf("parent.leela")).length,
        0,
        "other class: nothing",
      );
      // Tasks: students only.
      const [task] = await tasksOf("student.anu");
      assert.equal(task.title, "Mathematics: Exercise 4.2");
      assert.equal(task.due, day(4) + "T00:00:00.000Z");
      assert.equal(task.status, "needsAction");
      assert.match(task.notes, /Questions 1 to 10/);
      assert.match(task.notes, /at 5:00 PM \(school time\)/);
      assert.ok(
        !(await conn("parent.kavi")).taskListId,
        "parents get no task list",
      );
      assert.equal(
        (await get("student.anu", "/integrations/google/status")).body.google
          .sync.synced,
        2,
      );
    },
  );

  await t.test(
    "reschedule and cancel update the same event; repeats don't duplicate",
    async () => {
      let res = await patch("teacher.mira", "/sessions/" + session.id, {
        version: 1,
        startTime: "10:00",
        endTime: "10:45",
      });
      assert.equal(res.status, 200);
      session = res.body.session;
      await drain();
      let events = await eventsOf("student.anu");
      assert.equal(events.length, 1);
      assert.equal(
        events[0].start.dateTime,
        new Date(session.startsAt).toISOString(),
      );
      assert.equal(
        (await eventsOf("parent.kavi"))[0].start.dateTime,
        events[0].start.dateTime,
      );
      // Re-running every job changes nothing and makes no API call.
      const calls = fake.calls.length;
      await OutboxJob.updateMany({}, { status: "pending" });
      await drain();
      assert.equal((await eventsOf("student.anu")).length, 1);
      assert.equal(
        fake.calls.length,
        calls,
        "unchanged records cost no API call",
      );
      res = await post("teacher.mira", "/sessions/" + session.id + "/cancel", {
        version: session.version,
        reason: "Teacher training",
      });
      assert.equal(res.status, 200);
      await drain();
      events = await eventsOf("student.anu");
      assert.equal(events.length, 1);
      assert.equal(events[0].summary, "Cancelled: Mathematics – Fractions");
      assert.deepEqual(events[0].reminders, {
        useDefault: false,
        overrides: [],
      });
      assert.equal(events[0].transparency, "transparent");
      assert.match(events[0].description, /Cancelled: Teacher training/);
    },
  );

  await t.test(
    "homework edits, completion and removal reach the same task",
    async () => {
      let res = await patch("teacher.mira", "/homework/" + hw.id, {
        version: hw.version,
        title: "Exercise 4.3",
      });
      hw = res.body.homework;
      await drain();
      let tasks = await tasksOf("student.anu");
      assert.equal(tasks.length, 1);
      const taskId = tasks[0].id;
      assert.equal(tasks[0].title, "Mathematics: Exercise 4.3");
      // Completing in the app completes the Google task.
      res = await put("student.anu", "/homework/" + hw.id + "/progress", {
        status: "completed",
        version: 1,
      });
      assert.equal(res.status, 200);
      await drain();
      tasks = await tasksOf("student.anu");
      assert.equal(tasks[0].id, taskId);
      assert.equal(tasks[0].status, "completed");
      res = await put("student.anu", "/homework/" + hw.id + "/progress", {
        status: "pending",
        version: 2,
      });
      await drain();
      assert.equal((await tasksOf("student.anu"))[0].status, "needsAction");
      assert.equal((await tasksOf("student.anu"))[0].completed, null);
    },
  );

  await t.test(
    "completing in Google Tasks updates the student's own progress",
    async () => {
      const c = await conn("student.anu");
      const [task] = await tasksOf("student.anu");
      const later = new Date(Date.now() + 5000).toISOString();
      fake.taskLists
        .get(c.taskListId)
        .set(task.id, { ...task, status: "completed", updated: later });
      const out = await google.pollTasks();
      assert.equal(out.applied, 1);
      const mine = await get("student.anu", "/homework/" + hw.id);
      assert.equal(mine.body.homework.progress.status, "completed");
      const dev = await get("student.dev", "/homework/" + hw.id);
      assert.equal(
        dev.body.homework.progress.status,
        "pending",
        "only Anu's record",
      );
      const audit = await AuditLog.findOne({ operation: "homework.complete" })
        .sort({ at: -1 })
        .lean();
      assert.deepEqual(audit.fields, ["status", "source:google"]);
      // The change came from Google, so it isn't pushed back.
      await drain();
      const m = await ExternalMapping.findOne({
        kind: "task",
        remoteId: task.id,
      }).lean();
      assert.equal(m.status, "synced");
      // Polling again changes nothing.
      assert.equal((await google.pollTasks()).applied, 0);
    },
  );

  await t.test(
    "tie-break: an older Google change loses to the school record",
    async () => {
      const c = await conn("student.anu");
      const [task] = await tasksOf("student.anu");
      const m = await ExternalMapping.findOne({ remoteId: task.id }).lean();
      // Reopened in Google, but stamped before the app's latest change.
      const stale = new Date(
        new Date(m.remoteUpdatedAt).getTime() + 1,
      ).toISOString();
      await mongoose.connection
        .collection("homeworkProgress")
        .updateMany({}, { $set: { updatedAt: new Date(Date.now() + 60000) } });
      fake.taskLists
        .get(c.taskListId)
        .set(task.id, { ...task, status: "needsAction", updated: stale });
      const out = await google.pollTasks();
      assert.equal(out.applied, 0);
      assert.equal(out.pushed, 1);
      await drain();
      assert.equal(
        (await tasksOf("student.anu"))[0].status,
        "completed",
        "school record restored",
      );
    },
  );

  await t.test(
    "edits to school-owned fields in Google are put back",
    async () => {
      const c = await conn("student.anu");
      const [task] = await tasksOf("student.anu");
      fake.taskLists.get(c.taskListId).set(task.id, {
        ...task,
        title: "my own title",
        updated: new Date(Date.now() + 120000).toISOString(),
      });
      await google.pollTasks();
      await drain();
      assert.equal(
        (await tasksOf("student.anu"))[0].title,
        "Mathematics: Exercise 4.3",
      );
    },
  );

  await t.test(
    "deleting a task in Google never deletes school homework",
    async () => {
      const c = await conn("student.anu");
      const [task] = await tasksOf("student.anu");
      fake.taskLists.get(c.taskListId).set(task.id, {
        ...task,
        deleted: true,
        updated: new Date(Date.now() + 180000).toISOString(),
      });
      assert.equal((await google.pollTasks()).removed, 1);
      assert.equal(
        (await get("student.anu", "/homework/" + hw.id)).status,
        200,
      );
      // A teacher edit doesn't bring it back...
      const res = await patch("teacher.mira", "/homework/" + hw.id, {
        version: hw.version,
        description: "Questions 1 to 12",
      });
      hw = res.body.homework;
      await drain();
      assert.equal((await tasksOf("student.anu")).length, 0);
      let status = (await get("student.anu", "/integrations/google/status"))
        .body.google;
      assert.equal(status.sync.removedInGoogle, 1);
      // ...but Resync does.
      const r = await post("student.anu", "/integrations/google/resync", {});
      assert.equal(r.status, 200);
      await drain();
      const tasks = await tasksOf("student.anu");
      assert.equal(tasks.length, 1);
      assert.match(tasks[0].notes, /Questions 1 to 12/);
      status = (await get("student.anu", "/integrations/google/status")).body
        .google;
      assert.equal(status.sync.removedInGoogle, 0);
    },
  );

  await t.test("teacher removal cleans up the task", async () => {
    const res = await post("teacher.mira", "/homework/" + hw.id + "/remove", {
      version: hw.version,
    });
    assert.equal(res.status, 200);
    await drain();
    assert.equal((await tasksOf("student.anu")).length, 0);
    const m = await ExternalMapping.findOne({
      kind: "task",
      entityId: hw.id,
    }).lean();
    assert.equal(m.status, "removed");
  });

  await t.test("refreshed and rotated tokens are saved encrypted", async () => {
    await GoogleConnection.updateOne(
      { userId: await userId("student.anu") },
      { $set: { accessExpiresAt: new Date(Date.now() - 1000) } },
    );
    fake.rotateRefreshTo = "refresh-rotated";
    const before = fake.refreshes;
    hw = (
      await post("teacher.mira", "/homework", {
        classId: classA,
        subjectCode: "SCI",
        title: "Leaf diagram",
        dueDate: day(6),
      })
    ).body.homework;
    await drain();
    assert.ok(fake.refreshes > before);
    await new Promise((r) => setTimeout(r, 50));
    const c = await conn("student.anu");
    assert.equal(cipher.decrypt(c.refreshToken), "refresh-rotated");
    assert.ok(c.accessExpiresAt > new Date());
    assert.ok(!JSON.stringify(c).includes("refresh-rotated"));
    fake.rotateRefreshTo = null;
  });

  await t.test("Google 429/5xx retry with backoff", async () => {
    fake.plan.push({
      op: "insertTask",
      error: googleError(429, "rateLimitExceeded"),
    });
    const created = (
      await post("teacher.mira", "/homework", {
        classId: classA,
        subjectCode: "MAT",
        title: "Rate limited",
        dueDate: day(7),
      })
    ).body.homework;
    await email.dispatchOutbox(50);
    const out = await google.processPending(50);
    assert.equal(out.retry, 1);
    let m = await ExternalMapping.findOne({
      kind: "task",
      entityId: created.id,
    }).lean();
    assert.equal(m.status, "pending");
    assert.equal(m.attempts, 1);
    assert.equal(m.lastError, "429 rateLimitExceeded");
    assert.ok(m.nextAttemptAt > clock());
    offset += 120000;
    await google.processPending(50);
    m = await ExternalMapping.findOne({
      kind: "task",
      entityId: created.id,
    }).lean();
    assert.equal(m.status, "synced");
    offset = 0;
  });

  await t.test(
    "an uncertain create is reconciled, not duplicated",
    async () => {
      // Google created the task but the response was lost (503 after write).
      fake.plan.push({
        op: "insertTask",
        error: googleError(503),
        afterWrite: true,
      });
      const created = (
        await post("teacher.mira", "/homework", {
          classId: classA,
          subjectCode: "MAT",
          title: "Lost response",
          dueDate: day(8),
        })
      ).body.homework;
      await email.dispatchOutbox(50);
      await google.processPending(50);
      let m = await ExternalMapping.findOne({
        kind: "task",
        entityId: created.id,
      }).lean();
      assert.equal(m.uncertain, true);
      offset += 120000;
      await google.processPending(50);
      offset = 0;
      m = await ExternalMapping.findOne({
        kind: "task",
        entityId: created.id,
      }).lean();
      assert.equal(m.status, "synced");
      const copies = (await tasksOf("student.anu")).filter((x) =>
        x.title.endsWith("Lost response"),
      );
      assert.equal(copies.length, 1);
      assert.equal(copies[0].id, m.remoteId);
    },
  );

  await t.test(
    "a calendar deleted in Google is recreated and refilled",
    async () => {
      const before = await conn("parent.kavi");
      fake.calendars.delete(before.calendarId);
      await post("teacher.mira", "/sessions", {
        classId: classA,
        subjectCode: "SCI",
        topic: "Plants",
        date: day(5),
        startTime: "11:00",
        endTime: "11:45",
        repeatWeeks: 0,
      });
      await drain();
      const after = await conn("parent.kavi");
      assert.notEqual(after.calendarId, before.calendarId);
      const summaries = (await eventsOf("parent.kavi"))
        .map((e) => e.summary)
        .sort();
      assert.deepEqual(summaries, [
        "Cancelled: Mathematics – Fractions",
        "Science – Plants",
      ]);
    },
  );

  await t.test(
    "a revoked grant asks the person to reconnect; reconnecting resumes",
    async () => {
      fake.revokedGrant = true;
      await post("teacher.mira", "/homework", {
        classId: classA,
        subjectCode: "MAT",
        title: "While revoked",
        dueDate: day(9),
      });
      await drain();
      const status = (await get("student.anu", "/integrations/google/status"))
        .body.google;
      assert.equal(status.status, "reconnect_required");
      assert.ok(status.sync.pending >= 1, "nothing lost while waiting");
      const bell = await Notification.findOne({
        event: "google.reconnect",
      }).lean();
      assert.equal(bell.title, "Reconnect your Google account");
      assert.equal(bell.link, "/workspace/profile");
      assert.equal(
        (await post("student.anu", "/integrations/google/resync", {})).status,
        409,
      );
      // Reconnect with the same Google account: same list, no duplicates.
      fake.revokedGrant = false;
      const listBefore = (await conn("student.anu")).taskListId;
      assert.equal(
        await connect("student.anu", ["calendar", "tasks"]),
        "connected",
      );
      await drain();
      const c = await conn("student.anu");
      assert.equal(c.status, "connected");
      assert.equal(c.taskListId, listBefore);
      const titles = (await tasksOf("student.anu")).map((x) => x.title);
      assert.equal(titles.filter((x) => x.endsWith("While revoked")).length, 1);
      assert.equal(new Set(titles).size, titles.length, "no duplicate tasks");
    },
  );

  await t.test(
    "a changed encryption key forces a reconnect, never a crash",
    async () => {
      const other = googleService(
        { ...config, TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64") },
        { adapter: fake, clock, log: quiet },
      );
      await ExternalMapping.updateMany(
        { userId: await userId("parent.kavi") },
        { $set: { status: "pending", nextAttemptAt: new Date(0) } },
      );
      const out = await other.processPending(50);
      assert.equal(out.reconnect, 1);
      assert.equal((await conn("parent.kavi")).status, "reconnect_required");
      await connect("parent.kavi", ["calendar"]);
    },
  );

  await t.test(
    "disconnect removes the app's calendar and list and revokes access",
    async () => {
      const c = await conn("student.anu");
      const res = await post(
        "student.anu",
        "/integrations/google/disconnect",
        {},
      );
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.google, { available: true, connected: false });
      assert.equal(fake.calendars.has(c.calendarId), false);
      assert.equal(fake.taskLists.has(c.taskListId), false);
      assert.ok(fake.revoked.includes(cipher.decrypt(c.refreshToken)));
      assert.equal(
        await GoogleConnection.countDocuments({ userId: c.userId }),
        0,
      );
      assert.equal(
        await ExternalMapping.countDocuments({ userId: c.userId }),
        0,
      );
      // School data is untouched.
      assert.equal((await get("student.anu", "/homework")).status, 200);
      // Disconnecting again is harmless.
      assert.equal(
        (await post("student.anu", "/integrations/google/disconnect", {}))
          .status,
        200,
      );
    },
  );
});
