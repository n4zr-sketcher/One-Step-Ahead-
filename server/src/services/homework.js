import mongoose from "mongoose";
import { subjects } from "../models/school.js";
import {
  findHomework,
  findProgress,
  homeworkById,
  insertHomework,
  insertProgress,
  updateHomework,
  updateProgress,
} from "../repositories/homework.js";
import { audit, enqueue, sessionById } from "../repositories/sessions.js";
import { classRoster } from "../repositories/attendance.js";
import { studentRecords } from "../repositories/accounts.js";
import { authorizedAssignment, children } from "./profile.js";
import { visibleFilter } from "./sessions.js";
import { addDays, zonedInstant } from "../utils/schoolTime.js";
import { HttpError, notFound } from "../utils/http.js";

const { ObjectId } = mongoose.Types;
const windowMs = 180 * 86400000; // lists show work due in the last 180 days onward

/* ── Helpers ───────────────────────────────────────────────────────── */

/** Overdue after the due time, or after the due date ends when no time is set. */
function dueAtFor(dueDate, dueTime, zone) {
  const at = dueTime
    ? zonedInstant(dueDate, dueTime, zone)
    : zonedInstant(addDays(dueDate, 1), "00:00", zone);
  if (!at) throw new HttpError(422, "invalid_time");
  return at;
}

export function progressStatus(hw, row, now) {
  if (row?.status === "completed") return "completed";
  return now >= hw.dueAt ? "overdue" : "pending";
}

function view(h) {
  return {
    id: String(h._id),
    schoolClass: h.classId?._id
      ? {
          id: String(h.classId._id),
          grade: h.classId.grade,
          section: h.classId.section,
          academicYear: h.classId.academicYear,
        }
      : { id: String(h.classId) },
    subjectCode: h.subjectCode,
    subjectName: subjects[h.subjectCode],
    teacher: h.teacherUserId?.name ?? null,
    title: h.title,
    description: h.description || "",
    dueDate: h.dueDate,
    dueTime: h.dueTime ?? null,
    dueAt: h.dueAt.toISOString(),
    sessionId: h.sessionId ? String(h.sessionId) : null,
    version: h.version,
  };
}

function progressView(hw, row, now) {
  const status = progressStatus(hw, row, now);
  return {
    status,
    completedAt: row?.completedAt?.toISOString() ?? null,
    completedLate: Boolean(row?.completedAt && row.completedAt > hw.dueAt),
    version: row?.version ?? 0,
  };
}

/** The learner whose homework is shown: a student themself or a parent's verified child. */
async function targetStudent(user, studentId) {
  if (user.role === "student") {
    if (studentId) throw new HttpError(422, "invalid_input");
    const [own] = await studentRecords({ userId: user._id });
    return own?.classId
      ? { id: String(own._id), classId: own.classId._id }
      : null;
  }
  if (user.role === "parent") {
    const [kid] = await children(user, studentId);
    return kid
      ? { id: kid.id, classId: new ObjectId(kid.schoolClass.id) }
      : null;
  }
  throw new HttpError(403, "forbidden");
}

const job = (type, entityType, doc, payload) => ({
  type,
  operationKey: type + ":" + doc._id + ":" + doc.version,
  entityType,
  entityId: doc._id,
  entityVersion: doc.version,
  payload,
});

async function checkSession(sessionId, classId, subjectCode) {
  const s = await sessionById(sessionId);
  if (
    !s ||
    String(s.classId) !== String(classId) ||
    s.subjectCode !== subjectCode ||
    s.status === "cancelled"
  )
    throw new HttpError(422, "invalid_session");
}

/* ── Reads ─────────────────────────────────────────────────────────── */

export async function listHomework(user, { status = "all", studentId }, now) {
  const since = new Date(now.getTime() - windowMs);
  if (user.role === "teacher") {
    if (studentId || status !== "all")
      throw new HttpError(422, "invalid_input");
    const filter = await visibleFilter(user);
    if (!filter) return [];
    const rows = await findHomework(
      { ...filter, status: "active", dueAt: { $gte: since } },
      { dueAt: -1 },
      200,
    );
    const progress = await findProgress({
      homeworkId: { $in: rows.map((h) => h._id) },
      status: "completed",
    });
    const rosters = new Map();
    for (const h of rows) {
      const key = String(h.classId._id);
      if (!rosters.has(key)) rosters.set(key, (await classRoster(key)).length);
    }
    return rows.map((h) => {
      const students = rosters.get(String(h.classId._id));
      const completed = progress.filter((p) =>
        p.homeworkId.equals(h._id),
      ).length;
      const open = Math.max(students - completed, 0);
      const late = now >= h.dueAt;
      return {
        ...view(h),
        counts: {
          students,
          completed,
          pending: late ? 0 : open,
          overdue: late ? open : 0,
        },
      };
    });
  }
  const learner = await targetStudent(user, studentId);
  if (!learner) return [];
  const rows = await findHomework({
    classId: learner.classId,
    status: "active",
    dueAt: { $gte: since },
  });
  const mine = new Map(
    (
      await findProgress({
        studentId: new ObjectId(learner.id),
        homeworkId: { $in: rows.map((h) => h._id) },
      })
    ).map((p) => [String(p.homeworkId), p]),
  );
  return rows
    .map((h) => ({
      ...view(h),
      progress: progressView(h, mine.get(String(h._id)), now),
    }))
    .filter((h) => status === "all" || h.progress.status === status);
}

export async function readHomework(user, id, { studentId } = {}, now) {
  const hw = (await findHomework({ _id: id, status: "active" }))[0];
  if (!hw) throw notFound();
  if (user.role === "teacher") {
    if (studentId) throw new HttpError(422, "invalid_input");
    await authorizedAssignment(user, String(hw.classId._id), hw.subjectCode);
    const [roster, rows] = await Promise.all([
      classRoster(hw.classId._id),
      findProgress({ homeworkId: hw._id }),
    ]);
    const byStudent = new Map(rows.map((p) => [String(p.studentId), p]));
    return {
      ...view(hw),
      students: roster.map((s) => ({
        ...s,
        ...progressView(hw, byStudent.get(s.id), now),
      })),
    };
  }
  const learner = await targetStudent(user, studentId);
  if (!learner || !learner.classId.equals(hw.classId._id)) throw notFound();
  const [row] = await findProgress({
    homeworkId: hw._id,
    studentId: new ObjectId(learner.id),
  });
  return { ...view(hw), progress: progressView(hw, row, now) };
}

/** Unfinished work for one learner, soonest first (recent overdue included). */
export async function homeworkDue(student, now, limit = 5) {
  const rows = await findHomework({
    classId: new ObjectId(student.schoolClass.id),
    status: "active",
    dueAt: { $gte: new Date(now.getTime() - 30 * 86400000) },
  });
  const done = new Set(
    (
      await findProgress({
        studentId: new ObjectId(student.id),
        status: "completed",
        homeworkId: { $in: rows.map((h) => h._id) },
      })
    ).map((p) => String(p.homeworkId)),
  );
  return rows
    .filter((h) => !done.has(String(h._id)))
    .slice(0, limit)
    .map((h) => ({ ...view(h), progress: progressView(h, null, now) }));
}

/* ── Teacher writes ────────────────────────────────────────────────── */

export async function createHomework(user, input, config, now) {
  await authorizedAssignment(user, input.classId, input.subjectCode);
  const dueAt = dueAtFor(input.dueDate, input.dueTime, config.SCHOOL_TIMEZONE);
  if (dueAt <= now) throw new HttpError(422, "due_in_past");
  if (input.sessionId)
    await checkSession(input.sessionId, input.classId, input.subjectCode);
  const classId = new ObjectId(input.classId);
  const roster = await classRoster(classId);
  const id = await mongoose.connection.transaction(async (session) => {
    const hw = await insertHomework(
      {
        classId,
        subjectCode: input.subjectCode,
        teacherUserId: user._id,
        title: input.title,
        description: input.description,
        dueDate: input.dueDate,
        dueTime: input.dueTime,
        dueAt,
        sessionId: input.sessionId,
      },
      session,
    );
    await insertProgress(
      roster.map((s) => ({ homeworkId: hw._id, studentId: s.id })),
      session,
    );
    await enqueue(
      [job("homework.created", "homework", hw, { homeworkId: String(hw._id) })],
      session,
    );
    await audit(
      {
        userId: user._id,
        operation: "homework.create",
        entityType: "homework",
        entityId: hw._id,
        fields: ["title", "dueDate"],
      },
      session,
    );
    return hw._id;
  });
  return readHomework(user, id, {}, now);
}

async function ownedHomework(user, id) {
  if (user.role !== "teacher") throw new HttpError(403, "forbidden");
  const current = await homeworkById(id);
  if (!current) throw notFound();
  await authorizedAssignment(
    user,
    String(current.classId),
    current.subjectCode,
  );
  if (current.status === "removed")
    throw new HttpError(409, "homework_removed");
  return current;
}

export async function editHomework(user, id, input, config, now) {
  const current = await ownedHomework(user, id);
  const { version, ...changes } = input;
  const set = {};
  const unset = [];
  for (const [key, value] of Object.entries(changes)) {
    const before = current[key] == null ? null : String(current[key]);
    if (value === null) {
      if (before !== null) unset.push(key);
    } else if (value !== before) set[key] = value;
  }
  if ("dueDate" in set || "dueTime" in set || unset.includes("dueTime")) {
    set.dueAt = dueAtFor(
      set.dueDate ?? current.dueDate,
      unset.includes("dueTime") ? undefined : (set.dueTime ?? current.dueTime),
      config.SCHOOL_TIMEZONE,
    );
    if (set.dueAt <= now) throw new HttpError(422, "due_in_past");
  }
  if (set.sessionId)
    await checkSession(set.sessionId, current.classId, current.subjectCode);
  if (!Object.keys(set).length && !unset.length) {
    if (current.version !== version)
      throw new HttpError(409, "version_conflict");
    return readHomework(user, id, {}, now);
  }
  await mongoose.connection.transaction(async (session) => {
    const saved = await updateHomework(
      current._id,
      version,
      set,
      unset,
      session,
    );
    if (!saved) throw new HttpError(409, "version_conflict");
    await enqueue(
      [
        job("homework.updated", "homework", saved, {
          homeworkId: String(saved._id),
        }),
      ],
      session,
    );
    await audit(
      {
        userId: user._id,
        operation: "homework.update",
        entityType: "homework",
        entityId: saved._id,
        fields: [...Object.keys(set), ...unset],
      },
      session,
    );
  });
  return readHomework(user, id, {}, now);
}

export async function removeHomework(user, id, { version }, now) {
  const current = await ownedHomework(user, id);
  await mongoose.connection.transaction(async (session) => {
    const saved = await updateHomework(
      current._id,
      version,
      { status: "removed", removedAt: now },
      [],
      session,
    );
    if (!saved) throw new HttpError(409, "version_conflict");
    await enqueue(
      [
        job("homework.removed", "homework", saved, {
          homeworkId: String(saved._id),
        }),
      ],
      session,
    );
    await audit(
      {
        userId: user._id,
        operation: "homework.remove",
        entityType: "homework",
        entityId: saved._id,
        fields: ["status"],
      },
      session,
    );
  });
  return { id, removed: true };
}

/* ── Student progress ──────────────────────────────────────────────── */

/**
 * A student's own completion. `source: "google"` marks changes read from
 * Google Tasks (audited as such, and not pushed back to Google).
 */
export async function setProgress(
  user,
  id,
  { status, version },
  now,
  { source = "app" } = {},
) {
  if (user.role !== "student") throw new HttpError(403, "forbidden");
  const learner = await targetStudent(user);
  const hw = await homeworkById(id);
  if (
    !learner ||
    !hw ||
    hw.status !== "active" ||
    !learner.classId.equals(hw.classId)
  )
    throw notFound();
  const studentId = new ObjectId(learner.id);
  try {
    await mongoose.connection.transaction(async (session) => {
      const [row] = await findProgress(
        { homeworkId: hw._id, studentId },
        session,
      );
      if ((row?.version ?? 0) !== version)
        throw new HttpError(409, "progress_conflict");
      if (row?.status === status || (!row && status === "pending")) return;
      const set = {
        status,
        completedAt: status === "completed" ? now : null,
      };
      const saved = row
        ? await updateProgress(row._id, row.version, set, session)
        : (
            await insertProgress(
              [{ homeworkId: hw._id, studentId, ...set }],
              session,
            )
          )[0];
      if (!saved) throw new HttpError(409, "progress_conflict");
      await enqueue(
        [
          job("homework.progress", "homeworkProgress", saved, {
            homeworkId: String(hw._id),
            studentId: learner.id,
            status,
            source,
          }),
        ],
        session,
      );
      await audit(
        {
          userId: user._id,
          operation:
            status === "completed" ? "homework.complete" : "homework.reopen",
          entityType: "homeworkProgress",
          entityId: saved._id,
          fields:
            source === "app" ? ["status"] : ["status", "source:" + source],
        },
        session,
      );
    });
  } catch (error) {
    if (error?.code === 11000) throw new HttpError(409, "progress_conflict");
    throw error;
  }
  return readHomework(user, id, {}, now);
}
