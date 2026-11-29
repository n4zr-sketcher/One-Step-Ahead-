import { createHash, randomBytes } from "node:crypto";
import { subjects } from "../models/school.js";
import {
  classifyGoogleError,
  googleAdapter,
  googleErrorCode,
  googleSettings,
  scopes,
  scopesFor,
} from "../adapters/google.js";
import {
  activeAccount,
  activeHomeworkForClass,
  authSessionActive,
  classStudents,
  connectionFor,
  connectionsWith,
  deleteConnection,
  deleteMappings,
  leaseMapping,
  mappingByRemote,
  mappingCounts,
  markPending,
  parentLinksOf,
  parentsOfStudents,
  pollableConnections,
  progressRow,
  resetMappings,
  saveMapping,
  saveState,
  sessionsForClasses,
  studentOfUser,
  studentsByIds,
  takeState,
  updateConnection,
  upsertConnection,
  usersWithPending,
} from "../repositories/google.js";
import { sessionById } from "../repositories/sessions.js";
import { homeworkById } from "../repositories/homework.js";
import {
  classById,
  userName,
  queueNotifications,
} from "../repositories/notifications.js";
import { accountById } from "../repositories/accounts.js";
import { setProgress } from "./homework.js";
import { retryDelay } from "./email.js";
import { formatDate, formatTime } from "./emailTemplates.js";
import { tokenCipher } from "../utils/tokenCipher.js";
import { HttpError } from "../utils/http.js";

const sha = (v) => createHash("sha256").update(String(v)).digest("hex");
const minute = 60 * 1000;
const familyRoles = ["student", "parent"];
const maxAttempts = 6;
const far = () => new Date(Date.now() + 365 * 86400000);
export const eventIdFor = (sessionId) => "osa" + String(sessionId);
const taskRef = (homeworkId) => "Ref: osa-" + homeworkId;

/**
 * Google Calendar (students and parents) and Google Tasks (students).
 * `adapter` may be injected; tests use a fake one.
 */
export function googleService(config, options = {}) {
  const settings = googleSettings(config);
  const adapter =
    options.adapter !== undefined
      ? options.adapter
      : settings.available
        ? googleAdapter(config)
        : null;
  const available = settings.available && Boolean(adapter);
  const cipher = available ? tokenCipher(config.TOKEN_ENCRYPTION_KEY) : null;
  const clock = options.clock || (() => new Date());
  const log = options.log || console;
  const zone = config.SCHOOL_TIMEZONE;
  const link = (section) => config.APP_BASE_URL + "/workspace/" + section;

  const requireFamily = (user) => {
    if (!familyRoles.includes(user.role)) throw new HttpError(403, "forbidden");
  };
  const requireAvailable = () => {
    if (!available) throw new HttpError(503, "google_unavailable");
  };

  /* ── Who may see which classes ─────────────────────────────────────── */

  async function classIdsOf(userId, role) {
    if (role === "student") {
      const s = await studentOfUser(userId);
      return s ? [s.classId] : [];
    }
    const links = await parentLinksOf(userId);
    const kids = await studentsByIds(links?.linkedStudentIds || []);
    return [
      ...new Map(kids.map((k) => [String(k.classId), k.classId])).values(),
    ];
  }
  async function familyUserIds(classId) {
    const students = await classStudents(classId);
    const parents = await parentsOfStudents(students.map((s) => s._id));
    return [...students.map((s) => s.userId), ...parents.map((p) => p.userId)];
  }

  /* ── Connect ───────────────────────────────────────────────────────── */

  async function status(user) {
    requireFamily(user);
    const conn = available ? await connectionFor(user._id) : null;
    if (!conn) return { available, connected: false };
    const counts = await mappingCounts(user._id);
    return {
      available,
      connected: true,
      status: conn.status,
      googleEmail: conn.googleEmail ?? null,
      services: { calendar: conn.calendar, tasks: conn.tasks },
      connectedAt: conn.connectedAt,
      lastSyncAt: conn.lastSyncAt ?? null,
      sync: {
        pending: counts.pending || 0,
        synced: counts.synced || 0,
        failed: counts.failed || 0,
        removedInGoogle: counts.remote_deleted || 0,
      },
    };
  }

  /** Start OAuth: returns Google's URL and a nonce for the browser cookie. */
  async function authorize(user, authSessionId) {
    requireFamily(user);
    requireAvailable();
    const state = randomBytes(32).toString("base64url");
    const nonce = randomBytes(24).toString("base64url");
    const { url, codeVerifier } = await adapter.authUrl({
      state,
      scopes: scopesFor(user.role),
    });
    await saveState({
      stateHash: sha(state),
      nonceHash: sha(nonce),
      userId: user._id,
      authSessionId,
      codeVerifier: cipher.encrypt(codeVerifier),
      expiresAt: new Date(clock().getTime() + 10 * minute),
    });
    return { url, nonce };
  }

  /** Finish OAuth. Returns the app path to send the browser back to. */
  async function callback({ state, code, error }, nonce) {
    const back = (result) => "/workspace/profile?google=" + result;
    if (!available) return back("unavailable");
    if (!state) return back("invalid");
    const saved = await takeState(sha(state));
    const now = clock();
    if (!saved || saved.expiresAt <= now) return back("expired");
    // The same browser that started must finish (stops login-CSRF).
    if (!nonce || sha(nonce) !== saved.nonceHash) return back("invalid");
    if (!(await authSessionActive(saved.authSessionId, saved.userId, now)))
      return back("signed_out");
    const account = await activeAccount(saved.userId);
    if (!account || !familyRoles.includes(account.role)) return back("invalid");
    if (error) return back(error === "access_denied" ? "denied" : "failed");
    if (!code) return back("invalid");
    let tokens;
    try {
      tokens = await adapter.exchange({
        code,
        codeVerifier: cipher.decrypt(saved.codeVerifier),
      });
    } catch (e) {
      log.error("Google connection failed (" + googleErrorCode(e) + ").");
      return back("failed");
    }
    const granted = new Set(tokens.scopes);
    const calendar = granted.has(scopes.calendar);
    const tasks = account.role === "student" && granted.has(scopes.tasks);
    if (!tokens.refreshToken || (!calendar && !tasks)) {
      await adapter
        .revoke(tokens.refreshToken || tokens.accessToken)
        .catch(() => {});
      return back(tokens.refreshToken ? "no_access" : "failed");
    }
    const previous = await connectionFor(saved.userId);
    const set = {
      googleEmail: tokens.email ?? null,
      scopes: [...granted].filter((s) => s.startsWith("https://")),
      calendar,
      tasks,
      refreshToken: cipher.encrypt(tokens.refreshToken),
      accessToken: tokens.accessToken
        ? cipher.encrypt(tokens.accessToken)
        : undefined,
      accessExpiresAt: tokens.expiry ? new Date(tokens.expiry) : undefined,
      status: "connected",
      connectedAt: now,
    };
    if (
      !previous ||
      (previous.googleEmail && previous.googleEmail !== tokens.email)
    ) {
      // New (or different) Google account: start clean, poll changes from now.
      await deleteMappings(saved.userId);
      Object.assign(set, {
        tasksPolledAt: now,
        calendarId: null,
        taskListId: null,
      });
    }
    await upsertConnection(saved.userId, set);
    await backfill(saved.userId, account.role, { calendar, tasks });
    return back("connected");
  }

  /** Queue everything the person should see in Google. */
  async function backfill(userId, role, services) {
    const now = clock();
    const classIds = await classIdsOf(userId, role);
    const rows = [];
    if (services.calendar && classIds.length) {
      const until = new Date(
        now.getTime() + config.GOOGLE_CALENDAR_DAYS_AHEAD * 86400000,
      );
      for (const s of await sessionsForClasses(classIds, now, until))
        rows.push({ userId, kind: "event", entityId: s._id });
    }
    if (services.tasks && classIds[0])
      for (const hw of await activeHomeworkForClass(
        classIds[0],
        new Date(now - 7 * 86400000),
      ))
        rows.push({ userId, kind: "task", entityId: hw._id });
    await markPending(rows, now);
    return rows.length;
  }

  async function disconnect(user) {
    requireFamily(user);
    const conn = await connectionFor(user._id, true);
    if (!conn) return { available, connected: false };
    if (available) {
      try {
        // Remove what this app created, then revoke access.
        const api = apiFor(conn);
        if (conn.calendarId)
          await api.deleteCalendar(conn.calendarId).catch(ignoreGone);
        if (conn.taskListId)
          await api.deleteTaskList(conn.taskListId).catch(ignoreGone);
      } catch (e) {
        log.warn(
          "Google clean-up on disconnect skipped (" + googleErrorCode(e) + ").",
        );
      }
      try {
        await adapter.revoke(cipher.decrypt(conn.refreshToken));
      } catch (e) {
        log.warn("Google token revoke skipped (" + googleErrorCode(e) + ").");
      }
    }
    await deleteMappings(user._id);
    await deleteConnection(user._id);
    return { available, connected: false };
  }

  async function resync(user) {
    requireFamily(user);
    requireAvailable();
    const conn = await connectionFor(user._id);
    if (!conn) throw new HttpError(404, "not_connected");
    if (conn.status !== "connected")
      throw new HttpError(409, "reconnect_required");
    // Deleted-in-Google items are created again; everything else is re-sent.
    await resetMappings(
      user._id,
      { status: "remote_deleted" },
      { recreate: true },
    );
    await resetMappings(user._id, { status: { $in: ["synced", "failed"] } });
    await backfill(user._id, user.role, conn);
    return status(user);
  }

  /* ── Outbox → pending mappings ─────────────────────────────────────── */

  async function enqueueForJob(job) {
    if (!available) return;
    const p = job.payload || {};
    if (job.type.startsWith("session.")) {
      const conns = await connectionsWith(
        await familyUserIds(p.classId),
        "calendar",
      );
      await markPending(
        conns.map((c) => ({
          userId: c.userId,
          kind: "event",
          entityId: p.sessionId,
        })),
        clock(),
      );
    } else if (
      ["homework.created", "homework.updated", "homework.removed"].includes(
        job.type,
      )
    ) {
      const hw = await homeworkById(p.homeworkId);
      if (!hw) return;
      const students = await classStudents(hw.classId);
      const conns = await connectionsWith(
        students.map((s) => s.userId),
        "tasks",
      );
      await markPending(
        conns.map((c) => ({
          userId: c.userId,
          kind: "task",
          entityId: hw._id,
        })),
        clock(),
      );
    } else if (job.type === "homework.progress" && p.source !== "google") {
      const [student] = await studentsByIds([p.studentId]);
      if (!student) return;
      const conns = await connectionsWith([student.userId], "tasks");
      await markPending(
        conns.map((c) => ({
          userId: c.userId,
          kind: "task",
          entityId: p.homeworkId,
        })),
        clock(),
      );
    }
  }

  /* ── Talking to Google for one connection ──────────────────────────── */

  function apiFor(conn) {
    let refreshToken;
    try {
      refreshToken = cipher.decrypt(conn.refreshToken);
    } catch {
      // TOKEN_ENCRYPTION_KEY changed: the stored grant can't be used.
      throw Object.assign(new Error("invalid_grant: token unreadable"), {
        status: 401,
      });
    }
    return adapter.session(
      {
        refreshToken,
        accessToken: conn.accessToken
          ? safeDecrypt(conn.accessToken)
          : undefined,
        expiry: conn.accessExpiresAt?.getTime(),
      },
      (t) => {
        // Persist refreshed (and rotated) tokens, encrypted.
        const set = {};
        if (t.access_token) set.accessToken = cipher.encrypt(t.access_token);
        if (t.expiry_date) set.accessExpiresAt = new Date(t.expiry_date);
        if (t.refresh_token) set.refreshToken = cipher.encrypt(t.refresh_token);
        if (Object.keys(set).length)
          updateConnection(conn.userId, set).catch(() =>
            log.error("Could not save refreshed Google token."),
          );
      },
    );
  }
  function safeDecrypt(v) {
    try {
      return cipher.decrypt(v);
    } catch {
      return undefined;
    }
  }
  function ignoreGone(e) {
    if (classifyGoogleError(e) !== "notfound") throw e;
  }

  async function needsReconnect(userId, e) {
    await updateConnection(userId, {
      status: "reconnect_required",
      lastError: googleErrorCode(e),
    });
    const day = clock().toISOString().slice(0, 10);
    await queueNotifications([
      {
        key: "google.reconnect:" + userId + ":" + day,
        userId,
        category: "account",
        event: "google.reconnect",
        title: "Reconnect your Google account",
        body: "One Step Ahead can no longer update your Google Calendar or Tasks. Open your profile and choose Reconnect.",
        link: "/workspace/profile",
      },
    ]);
    log.warn("A Google connection needs to be reconnected.");
  }

  async function ensureCalendar(conn, api) {
    if (conn.calendarId) return conn.calendarId;
    const id = await api.createCalendar({
      summary: "One Step Ahead",
      description:
        "Classes from One Step Ahead. The school's timetable replaces changes made here.",
      timeZone: zone,
    });
    await updateConnection(conn.userId, { calendarId: id });
    conn.calendarId = id;
    return id;
  }
  async function ensureTaskList(conn, api) {
    if (conn.taskListId) return conn.taskListId;
    const id = await api.createTaskList({ title: "One Step Ahead" });
    await updateConnection(conn.userId, { taskListId: id });
    conn.taskListId = id;
    return id;
  }

  async function eventBody(s) {
    const [schoolClass, teacher] = await Promise.all([
      classById(s.classId),
      userName(s.teacherUserId),
    ]);
    const cancelled = s.status === "cancelled";
    const subject = subjects[s.subjectCode] || s.subjectCode;
    return {
      summary: (cancelled ? "Cancelled: " : "") + subject + " – " + s.topic,
      description: [
        (schoolClass
          ? "Class " + schoolClass.grade + " " + schoolClass.section + " · "
          : "") + subject,
        teacher?.name ? "Teacher: " + teacher.name : "",
        cancelled && s.cancelReason ? "Cancelled: " + s.cancelReason : "",
        s.description || "",
        "Open in One Step Ahead: " + link("sessions"),
      ]
        .filter(Boolean)
        .join("\n"),
      start: { dateTime: s.startsAt.toISOString(), timeZone: zone },
      end: { dateTime: s.endsAt.toISOString(), timeZone: zone },
      status: "confirmed",
      transparency: cancelled ? "transparent" : "opaque",
      // Reminders follow each person's own Google settings; none once cancelled.
      reminders: cancelled
        ? { useDefault: false, overrides: [] }
        : { useDefault: true },
      extendedProperties: { private: { osaSessionId: String(s._id) } },
    };
  }

  function taskBody(hw, done) {
    const subject = subjects[hw.subjectCode] || hw.subjectCode;
    return {
      title: subject + ": " + hw.title,
      notes: [
        hw.description || "",
        hw.dueTime
          ? "Due " +
            formatDate(hw.dueDate) +
            " at " +
            formatTime(hw.dueTime) +
            " (school time)."
          : "Due by the end of " + formatDate(hw.dueDate) + ".",
        "Open in One Step Ahead: " + link("homework"),
        taskRef(hw._id),
      ]
        .filter(Boolean)
        .join("\n"),
      // Google Tasks keeps dates only; the exact time stays in the app.
      due: hw.dueDate + "T00:00:00.000Z",
      status: done ? "completed" : "needsAction",
      ...(done ? {} : { completed: null }),
    };
  }

  const synced = (m, set) =>
    saveMapping(m._id, {
      status: "synced",
      attempts: 0,
      uncertain: false,
      lastError: null,
      syncedAt: clock(),
      ...set,
    });

  async function syncEvent(conn, api, m) {
    const s = await sessionById(m.entityId);
    const account = await accountById(conn.userId);
    const allowed =
      s &&
      account &&
      conn.calendar &&
      (await classIdsOf(conn.userId, account.role)).some((c) =>
        c.equals(s.classId),
      );
    if (!allowed) {
      if (m.remoteId && conn.calendarId)
        await api.deleteEvent(conn.calendarId, m.remoteId).catch(ignoreGone);
      return saveMapping(m._id, {
        status: "removed",
        attempts: 0,
        lastError: null,
      });
    }
    const body = await eventBody(s);
    const hash = sha(JSON.stringify(body));
    if (m.remoteId && m.syncedHash === hash) return synced(m, {});
    const eventId = eventIdFor(s._id);
    const put = async () => {
      const calendarId = await ensureCalendar(conn, api);
      try {
        return await api.updateEvent(calendarId, eventId, body);
      } catch (e) {
        if (classifyGoogleError(e) !== "notfound") throw e;
      }
      try {
        // The fixed event ID makes a retried create safe: 409 means it exists.
        return await api.insertEvent(calendarId, { ...body, id: eventId });
      } catch (e) {
        if (classifyGoogleError(e) === "conflict")
          return api.updateEvent(calendarId, eventId, body);
        throw e;
      }
    };
    try {
      await put();
    } catch (e) {
      if (classifyGoogleError(e) !== "notfound") throw e;
      // The calendar itself is gone (deleted in Google): make a new one and
      // resend every class to it.
      await updateConnection(conn.userId, { calendarId: null });
      conn.calendarId = null;
      await resetMappings(conn.userId, { kind: "event", status: "synced" });
      await put();
    }
    await updateConnection(conn.userId, { lastSyncAt: clock() });
    return synced(m, { remoteId: eventId, syncedHash: hash });
  }

  async function syncTask(conn, api, m) {
    const hw = await homeworkById(m.entityId);
    const student = await studentOfUser(conn.userId);
    const valid =
      hw &&
      hw.status === "active" &&
      student &&
      conn.tasks &&
      student.classId.equals(hw.classId);
    if (!valid) {
      // Teacher removed it (or the student moved class): clean up the task.
      if (m.remoteId && conn.taskListId)
        await api.deleteTask(conn.taskListId, m.remoteId).catch(ignoreGone);
      return saveMapping(m._id, {
        status: "removed",
        attempts: 0,
        lastError: null,
      });
    }
    const progress = await progressRow(hw._id, student._id);
    const body = taskBody(hw, progress?.status === "completed");
    const hash = sha(JSON.stringify(body));
    if (m.remoteId && m.syncedHash === hash) return synced(m, {});
    const listId = await ensureTaskList(conn, api);
    let task;
    if (m.remoteId) {
      try {
        task = await api.patchTask(listId, m.remoteId, body);
      } catch (e) {
        if (classifyGoogleError(e) !== "notfound") throw e;
        // The student deleted the task in Google: respect that. The school's
        // homework is untouched; Resync puts it back.
        return saveMapping(m._id, { status: "remote_deleted", attempts: 0 });
      }
    } else {
      if (m.uncertain) {
        // A previous create may have worked: look for it before creating again.
        const found = (await api.listTasks(listId, {})).find((t) =>
          String(t.notes || "").includes(taskRef(hw._id)),
        );
        if (found) task = await api.patchTask(listId, found.id, body);
      }
      if (!task)
        try {
          task = await api.insertTask(listId, body);
        } catch (e) {
          if (classifyGoogleError(e) === "retry") e.uncertainCreate = true;
          throw e;
        }
    }
    await updateConnection(conn.userId, { lastSyncAt: clock() });
    return synced(m, {
      remoteId: task.id,
      syncedHash: hash,
      remoteStatus: task.status,
      remoteUpdatedAt: task.updated ? new Date(task.updated) : clock(),
    });
  }

  /** Sync waiting mappings. Returns counts by outcome. */
  async function processPending(max = 25) {
    const out = { synced: 0, retry: 0, failed: 0, reconnect: 0 };
    if (!available) return out;
    let budget = max;
    for (const userId of await usersWithPending(clock())) {
      if (budget <= 0) break;
      const conn = await connectionFor(userId, true);
      if (!conn || conn.status !== "connected") continue;
      let api;
      try {
        api = apiFor(conn);
      } catch (e) {
        await needsReconnect(userId, e);
        out.reconnect++;
        continue;
      }
      while (budget > 0) {
        const m = await leaseMapping([userId], clock(), 2 * minute);
        if (!m) break;
        budget--;
        try {
          if (m.kind === "event") await syncEvent(conn, api, m);
          else await syncTask(conn, api, m);
          out.synced++;
        } catch (e) {
          const kind = classifyGoogleError(e);
          const code = googleErrorCode(e);
          if (kind === "auth") {
            await saveMapping(m._id, { lastError: code });
            await needsReconnect(userId, e);
            out.reconnect++;
            break;
          }
          const attempts = m.attempts + 1;
          const giveUp = kind !== "retry" || attempts >= maxAttempts;
          await saveMapping(
            m._id,
            {
              status: giveUp ? "failed" : "pending",
              lastError: code,
              nextAttemptAt: giveUp
                ? far()
                : new Date(clock().getTime() + retryDelay(attempts, 30)),
              ...(e.uncertainCreate ? { uncertain: true } : {}),
            },
            { attempts: 1 },
          );
          if (giveUp) out.failed++;
          else out.retry++;
          if (kind === "retry") break; // back off this account for now
        }
      }
    }
    return out;
  }

  /* ── Google Tasks → school (two-way completion) ────────────────────── */

  async function pollTasks() {
    const out = { checked: 0, applied: 0, pushed: 0, removed: 0 };
    if (!available) return out;
    for (const conn of await pollableConnections()) {
      const started = clock();
      const since = conn.tasksPolledAt
        ? new Date(conn.tasksPolledAt.getTime() - 2 * minute) // overlap
        : new Date(started.getTime() - 86400000);
      try {
        const api = apiFor(conn);
        const items = await api.listTasks(conn.taskListId, {
          updatedMin: since.toISOString(),
        });
        const student = await studentOfUser(conn.userId);
        const account = await accountById(conn.userId);
        for (const t of items) {
          const m = await mappingByRemote(conn.userId, t.id);
          if (!m || m.status === "removed") continue;
          out.checked++;
          if (t.deleted) {
            if (m.status !== "remote_deleted") {
              await saveMapping(m._id, { status: "remote_deleted" });
              out.removed++;
            }
            continue;
          }
          const remoteAt = new Date(t.updated);
          // Our own write, or a change already handled.
          if (m.remoteUpdatedAt && remoteAt <= m.remoteUpdatedAt) continue;
          const hw = await homeworkById(m.entityId);
          if (!hw || hw.status !== "active" || !student) continue;
          const progress = await progressRow(hw._id, student._id);
          const local =
            progress?.status === "completed" ? "completed" : "pending";
          const remote = t.status === "completed" ? "completed" : "pending";
          const expected = taskBody(hw, local === "completed");
          const drifted =
            t.title !== expected.title ||
            String(t.due || "").slice(0, 10) !== hw.dueDate;
          // The school owns the title, notes and date: put them back if edited.
          let pushBack = drifted;
          if (remote !== local) {
            const localAt = progress?.updatedAt ?? new Date(0);
            // Latest change wins; on a tie the school's record wins.
            if (remoteAt > localAt) {
              try {
                await setProgress(
                  account,
                  String(hw._id),
                  { status: remote, version: progress?.version ?? 0 },
                  clock(),
                  { source: "google" },
                );
                out.applied++;
              } catch (e) {
                if (e instanceof HttpError) continue; // changed meanwhile; next poll
                throw e;
              }
            } else pushBack = true;
          }
          if (pushBack) {
            await markPending(
              [{ userId: conn.userId, kind: "task", entityId: hw._id }],
              clock(),
              { force: true },
            );
            out.pushed++;
          }
          await saveMapping(m._id, {
            remoteStatus: t.status,
            remoteUpdatedAt: remoteAt,
          });
        }
        await updateConnection(conn.userId, {
          tasksPolledAt: started,
          lastSyncAt: clock(),
        });
      } catch (e) {
        if (classifyGoogleError(e) === "auth")
          await needsReconnect(conn.userId, e);
        else
          log.warn("Google Tasks check failed (" + googleErrorCode(e) + ").");
      }
    }
    return out;
  }

  return {
    available,
    status,
    authorize,
    callback,
    disconnect,
    resync,
    enqueueForJob,
    processPending,
    pollTasks,
  };
}
