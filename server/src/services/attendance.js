import mongoose from "mongoose";
import { subjects } from "../models/school.js";
import {
  classRoster,
  existingJobKeys,
  findRecords,
  holidayOn,
  holidaysBetween,
  insertRecords,
  updateRecord,
} from "../repositories/attendance.js";
import {
  audit,
  enqueue,
  lockTimetables,
  sessionById,
} from "../repositories/sessions.js";
import {
  assignments,
  authorizedAssignment,
  children,
  profile,
} from "./profile.js";
import { isLow, policyFrom, tally } from "../utils/attendanceMath.js";
import { daysBetween, sessionStatus, zoneParts } from "../utils/schoolTime.js";
import { HttpError, notFound } from "../utils/http.js";

const { ObjectId } = mongoose.Types;
export const maxSummaryDays = 366;

/* ── Scope: which register a teacher is looking at ─────────────────── */

async function resolveScope(user, query) {
  if (user.role !== "teacher") throw new HttpError(403, "forbidden");
  if (query.sessionId) {
    const s = await sessionById(query.sessionId);
    if (!s) throw notFound();
    const a = await authorizedAssignment(
      user,
      String(s.classId),
      s.subjectCode,
    );
    return {
      kind: "session",
      classId: s.classId,
      date: s.date,
      sessionId: s._id,
      subjectCode: s.subjectCode,
      schoolClass: a.schoolClass,
      session: s,
      filter: { kind: "session", sessionId: s._id },
      lockKey: "attendance:session:" + s._id,
    };
  }
  // Daily register: any teacher assigned to the class, in any subject.
  const a = (await assignments(user)).find(
    (x) => x.schoolClass.id === query.classId,
  );
  if (!a) throw notFound();
  const classId = new ObjectId(query.classId);
  return {
    kind: "daily",
    classId,
    date: query.date,
    schoolClass: a.schoolClass,
    filter: { kind: "daily", classId, date: query.date },
    lockKey: "attendance:daily:" + query.classId + ":" + query.date,
  };
}

/** Why this register can't be changed right now, or null when it can. */
function closedReason(scope, holiday, config, now) {
  if (holiday) return new HttpError(422, "holiday");
  if (scope.kind === "daily") {
    const today = zoneParts(now, config.SCHOOL_TIMEZONE).date;
    if (scope.date > today) return new HttpError(422, "future_date");
    return null;
  }
  if (scope.session.status === "cancelled")
    return new HttpError(409, "session_cancelled");
  if (now < scope.session.startsAt)
    return new HttpError(422, "session_not_started");
  return null;
}

function sessionInfo(s, now) {
  return {
    id: String(s._id),
    subjectCode: s.subjectCode,
    subjectName: subjects[s.subjectCode],
    topic: s.topic,
    date: s.date,
    startTime: s.startTime,
    endTime: s.endTime,
    status: sessionStatus(s, now),
  };
}

/* ── Teacher register ──────────────────────────────────────────────── */

export async function readRoster(user, query, config, now) {
  const scope = await resolveScope(user, query);
  const [students, records, holiday] = await Promise.all([
    classRoster(scope.classId),
    findRecords(scope.filter),
    holidayOn(scope.date),
  ]);
  const byStudent = new Map(records.map((r) => [String(r.studentId), r]));
  const rows = students.map((s) => {
    const r = byStudent.get(s.id);
    return {
      ...s,
      status: r?.status ?? null,
      version: r?.version ?? 0,
    };
  });
  const closed = closedReason(scope, holiday, config, now);
  return {
    kind: scope.kind,
    date: scope.date,
    schoolClass: scope.schoolClass,
    session: scope.session ? sessionInfo(scope.session, now) : undefined,
    holiday: holiday?.name ?? null,
    editable: !closed,
    closedReason: closed?.code,
    students: rows,
    counts: tally(
      rows.map((r) => r.status),
      policyFrom(config),
    ),
  };
}

function absentJob(r) {
  return {
    type: "attendance.absent",
    operationKey: "attendance.absent:" + r._id + ":" + r.version,
    entityType: "attendance",
    entityId: r._id,
    entityVersion: r.version,
    payload: {
      studentId: String(r.studentId),
      classId: String(r.classId),
      date: r.date,
    },
  };
}

/** Queue absence and low-attendance notices for the daily register (Phase 09 delivers). */
async function queueNotices(scope, saved, policy, session) {
  const jobs = saved.filter((r) => r.status === "absent").map(absentJob);
  const month = scope.date.slice(0, 7);
  const holidays = new Set(
    (await holidaysBetween(month + "-01", month + "-31")).map((h) => h.date),
  );
  for (const studentId of new Set(saved.map((r) => String(r.studentId)))) {
    const rows = await findRecords(
      {
        kind: "daily",
        studentId: new ObjectId(studentId),
        date: { $gte: month + "-01", $lte: month + "-31" },
      },
      session,
    );
    const t = tally(
      rows.filter((r) => !holidays.has(r.date)).map((r) => r.status),
      policy,
    );
    if (isLow(t, policy))
      jobs.push({
        type: "attendance.low",
        operationKey: "attendance.low:" + studentId + ":" + month,
        entityType: "student",
        entityId: new ObjectId(studentId),
        entityVersion: 1,
        payload: { studentId, month, percentage: t.percentage },
      });
  }
  const seen = await existingJobKeys(
    jobs.map((j) => j.operationKey),
    session,
  );
  const fresh = jobs.filter((j) => !seen.has(j.operationKey));
  if (fresh.length) await enqueue(fresh, session);
}

export async function saveRoster(user, body, config, now) {
  const { entries, reason, ...query } = body;
  const scope = await resolveScope(user, query);
  const holiday = await holidayOn(scope.date);
  const closed = closedReason(scope, holiday, config, now);
  if (closed) throw closed;
  const roster = new Set((await classRoster(scope.classId)).map((s) => s.id));
  const ids = entries.map((e) => e.studentId);
  if (new Set(ids).size !== ids.length)
    throw new HttpError(422, "invalid_input");
  if (ids.some((id) => !roster.has(id)))
    throw new HttpError(422, "unknown_student");
  const policy = policyFrom(config);
  try {
    await mongoose.connection.transaction(async (session) => {
      await lockTimetables([scope.lockKey], session);
      const existing = new Map(
        (
          await findRecords(
            {
              ...scope.filter,
              studentId: { $in: ids.map((id) => new ObjectId(id)) },
            },
            session,
          )
        ).map((r) => [String(r.studentId), r]),
      );
      const changes = [];
      const saved = [];
      const inserts = [];
      for (const e of entries) {
        const current = existing.get(e.studentId);
        if ((current?.version ?? 0) !== e.version)
          throw new HttpError(409, "attendance_conflict");
        if (!current) {
          inserts.push({
            kind: scope.kind,
            studentId: new ObjectId(e.studentId),
            classId: scope.classId,
            date: scope.date,
            sessionId: scope.sessionId,
            subjectCode: scope.subjectCode,
            status: e.status,
            markedBy: user._id,
          });
          changes.push({ studentId: e.studentId, from: null, to: e.status });
        } else if (current.status !== e.status) {
          const updated = await updateRecord(
            current._id,
            current.version,
            { status: e.status, markedBy: user._id },
            session,
          );
          if (!updated) throw new HttpError(409, "attendance_conflict");
          saved.push(updated);
          changes.push({
            studentId: e.studentId,
            from: current.status,
            to: e.status,
          });
        }
      }
      if (!changes.length) return;
      if (inserts.length)
        saved.push(...(await insertRecords(inserts, session)));
      const corrected = changes.some((c) => c.from !== null);
      await audit(
        {
          userId: user._id,
          operation: corrected ? "attendance.correct" : "attendance.mark",
          entityType: scope.kind === "daily" ? "class" : "session",
          entityId: scope.sessionId ?? scope.classId,
          fields: [scope.kind, scope.date],
          changes,
          reason: reason || undefined,
        },
        session,
      );
      if (config.ATTENDANCE_NOTIFY && scope.kind === "daily")
        await queueNotices(scope, saved, policy, session);
    });
  } catch (error) {
    if (error?.code === 11000) throw new HttpError(409, "attendance_conflict");
    throw error;
  }
  return readRoster(user, query, config, now);
}

/* ── Summaries ─────────────────────────────────────────────────────── */

function checkRange(from, to) {
  const days = daysBetween(from, to);
  if (days < 0 || days >= maxSummaryDays)
    throw new HttpError(422, "invalid_range");
}

async function holidayList(from, to) {
  const list = await holidaysBetween(from, to);
  return { list, dates: new Set(list.map((h) => h.date)) };
}

async function targetStudent(user, studentId) {
  if (user.role === "student") {
    if (studentId) throw new HttpError(422, "invalid_input");
    return (await profile(user)).enrollment;
  }
  if (user.role === "parent") {
    const kids = await children(user, studentId);
    return kids[0] ?? null;
  }
  throw new HttpError(403, "forbidden");
}

/** A student's own (or a parent's verified child's) attendance in a date range. */
export async function studentSummary(user, { from, to, studentId }, config) {
  checkRange(from, to);
  const student = await targetStudent(user, studentId);
  const policy = policyFrom(config);
  if (!student) return { student: null, policy };
  const holidays = await holidayList(from, to);
  const rows = (
    await findRecords({
      studentId: new ObjectId(student.id),
      date: { $gte: from, $lte: to },
    })
  ).filter((r) => !holidays.dates.has(r.date));
  const daily = rows
    .filter((r) => r.kind === "daily")
    .sort((a, b) => a.date.localeCompare(b.date));
  const dailyTally = tally(
    daily.map((r) => r.status),
    policy,
  );
  const sessions = Object.keys(subjects)
    .map((code) => {
      const mine = rows.filter(
        (r) => r.kind === "session" && r.subjectCode === code,
      );
      return mine.length
        ? {
            code,
            name: subjects[code],
            ...tally(
              mine.map((r) => r.status),
              policy,
            ),
          }
        : null;
    })
    .filter(Boolean);
  return {
    student,
    policy,
    from,
    to,
    days: daily.map((r) => ({ date: r.date, status: r.status })),
    holidays: holidays.list,
    daily: { ...dailyTally, low: isLow(dailyTally, policy) },
    sessions,
  };
}

/** Per-student daily attendance for a teacher's class in a date range. */
export async function classSummary(user, { classId, from, to }, config) {
  checkRange(from, to);
  const scope = await resolveScope(user, { classId, date: from });
  const policy = policyFrom(config);
  const [students, holidays, rows] = await Promise.all([
    classRoster(scope.classId),
    holidayList(from, to),
    findRecords({
      kind: "daily",
      classId: scope.classId,
      date: { $gte: from, $lte: to },
    }),
  ]);
  const counted = rows.filter((r) => !holidays.dates.has(r.date));
  return {
    schoolClass: scope.schoolClass,
    policy,
    from,
    to,
    markedDays: new Set(counted.map((r) => r.date)).size,
    holidays: holidays.list,
    students: students.map((s) => {
      const t = tally(
        counted
          .filter((r) => String(r.studentId) === s.id)
          .map((r) => r.status),
        policy,
      );
      return { ...s, ...t, low: isLow(t, policy) };
    }),
  };
}
