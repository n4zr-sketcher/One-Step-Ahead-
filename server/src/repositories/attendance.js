import { Attendance, Holiday } from "../models/attendance.js";
import { Student } from "../models/school.js";
import { OutboxJob } from "../models/outbox.js";

/** Active students in a class, by name, with only their public name. */
export async function classRoster(classId) {
  const rows = await Student.find({ classId })
    .select("userId classId")
    .populate({
      path: "userId",
      select: "name",
      match: { active: { $ne: false } },
    })
    .lean();
  return rows
    .filter((s) => s.userId)
    .map((s) => ({ id: String(s._id), name: s.userId.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function holidayOn(date) {
  return Holiday.findOne({ date }).lean();
}

export function holidaysBetween(from, to) {
  return Holiday.find({ date: { $gte: from, $lte: to } })
    .select("-_id date name")
    .sort("date")
    .lean();
}

export function findRecords(filter, session = null) {
  return Attendance.find(filter).session(session).lean();
}

export function insertRecords(docs, session) {
  return Attendance.insertMany(docs, { session });
}

/** Versioned status change; null when someone else changed the row first. */
export function updateRecord(id, version, set, session) {
  return Attendance.findOneAndUpdate(
    { _id: id, version },
    { $set: set, $inc: { version: 1 } },
    { returnDocument: "after", session },
  ).lean();
}

export async function existingJobKeys(keys, session) {
  if (!keys.length) return new Set();
  const rows = await OutboxJob.find({ operationKey: { $in: keys } })
    .select("operationKey")
    .session(session)
    .lean();
  return new Set(rows.map((r) => r.operationKey));
}
