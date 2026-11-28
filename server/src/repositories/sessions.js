import { ClassSession, ScheduleLock } from "../models/schedule.js";
import { OutboxJob } from "../models/outbox.js";
import { AuditLog } from "../models/security.js";

const withNames = (query) =>
  query
    .populate("classId", "grade section academicYear")
    .populate("teacherUserId", "name");

/** Bump timetable locks so concurrent writers to the same timetable conflict. */
export async function lockTimetables(keys, session) {
  for (const key of [...new Set(keys)].sort())
    await ScheduleLock.updateOne(
      { _id: key },
      { $inc: { n: 1 } },
      { upsert: true, session },
    );
}

/** Scheduled sessions on the class or teacher timetable that overlap the slot. */
export function findOverlaps(
  { classId, teacherUserId, startsAt, endsAt, excludeId },
  session,
) {
  const filter = {
    status: "scheduled",
    $or: [{ classId }, { teacherUserId }],
    startsAt: { $lt: endsAt },
    endsAt: { $gt: startsAt },
  };
  if (excludeId) filter._id = { $ne: excludeId };
  return ClassSession.find(filter).select("date").session(session).lean();
}

export function insertSessions(docs, session) {
  return ClassSession.insertMany(docs, { session });
}

export function sessionById(id, session = null) {
  return ClassSession.findById(id).session(session).lean();
}

/** Versioned update: returns null when the stored version has moved on. */
export function updateVersioned(id, version, set, session) {
  return ClassSession.findOneAndUpdate(
    { _id: id, version },
    { $set: set, $inc: { version: 1 } },
    { returnDocument: "after", runValidators: true, session },
  ).lean();
}

export function findSessions(filter, sort = { startsAt: 1 }, limit = 0) {
  return withNames(ClassSession.find(filter).sort(sort).limit(limit)).lean();
}

export function findSessionsByIds(ids) {
  return findSessions({ _id: { $in: ids } });
}

export function enqueue(jobs, session) {
  return OutboxJob.insertMany(jobs, { session });
}

export function audit(entry, session) {
  return AuditLog.create([entry], { session });
}
