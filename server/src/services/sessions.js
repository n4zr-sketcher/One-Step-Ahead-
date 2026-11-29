import mongoose from "mongoose";
import { subjects } from "../models/school.js";
import {
  audit,
  enqueue,
  findOverlaps,
  findSessions,
  findSessionsByIds,
  insertSessions,
  lockTimetables,
  sessionById,
  updateVersioned,
} from "../repositories/sessions.js";
import { studentRecords } from "../repositories/accounts.js";
import { assignments, authorizedAssignment, children } from "./profile.js";
import {
  addDays,
  daysBetween,
  sessionStatus,
  zonedInstant,
} from "../utils/schoolTime.js";
import { HttpError, notFound } from "../utils/http.js";

export const maxRangeDays = 62;
const { ObjectId } = mongoose.Types;

function view(s, now) {
  return {
    id: String(s._id),
    schoolClass: s.classId?._id
      ? {
          id: String(s.classId._id),
          grade: s.classId.grade,
          section: s.classId.section,
          academicYear: s.classId.academicYear,
        }
      : { id: String(s.classId) },
    subjectCode: s.subjectCode,
    subjectName: subjects[s.subjectCode],
    teacher: s.teacherUserId?.name ?? null,
    topic: s.topic,
    description: s.description || "",
    date: s.date,
    startTime: s.startTime,
    endTime: s.endTime,
    startsAt: s.startsAt.toISOString(),
    endsAt: s.endsAt.toISOString(),
    status: sessionStatus(s, now),
    cancelReason: s.status === "cancelled" ? s.cancelReason || "" : undefined,
    recurring: Boolean(s.recurrenceId),
    version: s.version,
  };
}

/** Mongo filter for the sessions this account may read; null when none. */
export async function visibleFilter(user, studentId) {
  if (user.role === "teacher") {
    if (studentId) throw new HttpError(422, "invalid_input");
    const list = await assignments(user);
    if (!list.length) return null;
    return {
      $or: list.map((a) => ({
        classId: new ObjectId(a.schoolClass.id),
        subjectCode: a.subjectCode,
      })),
    };
  }
  let classIds;
  if (user.role === "student") {
    if (studentId) throw new HttpError(422, "invalid_input");
    const own = await studentRecords({ userId: user._id });
    classIds = own.filter((s) => s.classId).map((s) => s.classId._id);
  } else if (user.role === "parent") {
    const kids = await children(user, studentId);
    classIds = kids.map((c) => new ObjectId(c.schoolClass.id));
  } else throw new HttpError(403, "forbidden");
  return classIds.length ? { classId: { $in: classIds } } : null;
}

export async function listSessions(user, { from, to, studentId }, now) {
  const days = daysBetween(from, to);
  if (days < 0 || days >= maxRangeDays)
    throw new HttpError(422, "invalid_range");
  const filter = await visibleFilter(user, studentId);
  if (!filter) return [];
  const rows = await findSessions({
    ...filter,
    date: { $gte: from, $lte: to },
  });
  return rows.map((s) => view(s, now));
}

export async function readSession(user, id, now) {
  const filter = await visibleFilter(user);
  if (!filter) throw notFound();
  const [row] = await findSessions({ ...filter, _id: id });
  if (!row) throw notFound();
  return view(row, now);
}

/** Next sessions (not ended, not cancelled) within a visibility filter. */
export async function upcoming(filter, now, limit = 5) {
  if (!filter) return [];
  const rows = await findSessions(
    { ...filter, status: "scheduled", endsAt: { $gt: now } },
    { startsAt: 1 },
    limit,
  );
  return rows.map((s) => view(s, now));
}

function slot(date, startTime, endTime, zone, now) {
  const startsAt = zonedInstant(date, startTime, zone);
  const endsAt = zonedInstant(date, endTime, zone);
  if (!startsAt || !endsAt) throw new HttpError(422, "invalid_time");
  if (endsAt <= startsAt) throw new HttpError(422, "invalid_time_range");
  if (startsAt <= now) throw new HttpError(422, "session_in_past");
  return { startsAt, endsAt };
}

const timetableKeys = (classId, teacherUserId) => [
  "class:" + classId,
  "teacher:" + teacherUserId,
];

const job = (type, s, extra = {}) => ({
  type,
  operationKey: type + ":" + s._id + ":" + s.version,
  entityType: "session",
  entityId: s._id,
  entityVersion: s.version,
  payload: { sessionId: String(s._id), classId: String(s.classId), ...extra },
});

async function assertFree(occurrences, session, excludeId) {
  const clashes = new Set();
  for (const o of occurrences) {
    const found = await findOverlaps({ ...o, excludeId }, session);
    if (found.length) clashes.add(o.date);
  }
  if (clashes.size)
    throw new HttpError(409, "session_conflict", { dates: [...clashes] });
}

export async function createSessions(user, input, config, now) {
  await authorizedAssignment(user, input.classId, input.subjectCode);
  const classId = new ObjectId(input.classId);
  const recurrenceId = input.repeatWeeks ? new ObjectId() : undefined;
  const occurrences = Array.from({ length: input.repeatWeeks + 1 }, (_, i) => {
    const date = addDays(input.date, 7 * i);
    return {
      classId,
      subjectCode: input.subjectCode,
      teacherUserId: user._id,
      topic: input.topic,
      description: input.description,
      date,
      startTime: input.startTime,
      endTime: input.endTime,
      recurrenceId,
      ...slot(
        date,
        input.startTime,
        input.endTime,
        config.SCHOOL_TIMEZONE,
        now,
      ),
    };
  });
  const ids = await mongoose.connection.transaction(async (session) => {
    await lockTimetables(timetableKeys(classId, user._id), session);
    await assertFree(occurrences, session);
    const saved = await insertSessions(occurrences, session);
    await enqueue(
      saved.map((s) => job("session.created", s)),
      session,
    );
    await audit(
      {
        userId: user._id,
        operation: "session.create",
        entityType: "session",
        entityId: saved[0]._id,
        fields: saved.map((s) => String(s._id)),
      },
      session,
    );
    return saved.map((s) => s._id);
  });
  return (await findSessionsByIds(ids)).map((s) => view(s, now));
}

/** Load a session the teacher may change (current assignment), else 404. */
async function ownedSession(user, id) {
  if (user.role !== "teacher") throw new HttpError(403, "forbidden");
  const current = await sessionById(id);
  if (!current) throw notFound();
  await authorizedAssignment(
    user,
    String(current.classId),
    current.subjectCode,
  );
  return current;
}

function assertOpen(current, now, changingTime) {
  if (current.status === "cancelled")
    throw new HttpError(409, "session_cancelled");
  if (now >= current.endsAt) throw new HttpError(409, "session_ended");
  if (changingTime && now >= current.startsAt)
    throw new HttpError(409, "session_started");
}

export async function editSession(user, id, input, config, now) {
  const current = await ownedSession(user, id);
  const { version, ...changes } = input;
  const next = { ...current, ...changes };
  const changingTime =
    next.date !== current.date ||
    next.startTime !== current.startTime ||
    next.endTime !== current.endTime;
  assertOpen(current, now, changingTime);
  const set = {};
  for (const key of Object.keys(changes))
    if (changes[key] !== current[key]) set[key] = changes[key];
  if (!Object.keys(set).length) {
    if (current.version !== version)
      throw new HttpError(409, "version_conflict");
    return readSession(user, id, now);
  }
  if (changingTime)
    Object.assign(
      set,
      slot(
        next.date,
        next.startTime,
        next.endTime,
        config.SCHOOL_TIMEZONE,
        now,
      ),
    );
  await mongoose.connection.transaction(async (session) => {
    if (changingTime) {
      await lockTimetables(
        timetableKeys(current.classId, current.teacherUserId),
        session,
      );
      await assertFree(
        [
          {
            classId: current.classId,
            teacherUserId: current.teacherUserId,
            date: next.date,
            startsAt: set.startsAt,
            endsAt: set.endsAt,
          },
        ],
        session,
        current._id,
      );
    }
    const saved = await updateVersioned(current._id, version, set, session);
    if (!saved) throw new HttpError(409, "version_conflict");
    await enqueue(
      [
        job(
          "session.updated",
          saved,
          changingTime
            ? {
                rescheduled: true,
                previous: {
                  date: current.date,
                  startTime: current.startTime,
                  endTime: current.endTime,
                },
              }
            : { rescheduled: false },
        ),
      ],
      session,
    );
    await audit(
      {
        userId: user._id,
        operation: changingTime ? "session.reschedule" : "session.update",
        entityType: "session",
        entityId: saved._id,
        fields: Object.keys(set),
      },
      session,
    );
  });
  return readSession(user, id, now);
}

export async function cancelSession(user, id, { version, reason }, now) {
  const current = await ownedSession(user, id);
  assertOpen(current, now, true);
  await mongoose.connection.transaction(async (session) => {
    const saved = await updateVersioned(
      current._id,
      version,
      { status: "cancelled", cancelledAt: now, cancelReason: reason },
      session,
    );
    if (!saved) throw new HttpError(409, "version_conflict");
    await enqueue([job("session.cancelled", saved)], session);
    await audit(
      {
        userId: user._id,
        operation: "session.cancel",
        entityType: "session",
        entityId: saved._id,
        fields: ["status", "cancelReason"],
      },
      session,
    );
  });
  return readSession(user, id, now);
}
