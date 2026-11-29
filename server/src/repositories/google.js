import {
  ExternalMapping,
  GoogleConnection,
  OAuthState,
} from "../models/google.js";
import { AuthSession } from "../models/security.js";
import { ClassSession } from "../models/schedule.js";
import { Homework, HomeworkProgress } from "../models/homework.js";
import { Parent, Student, User } from "../models/school.js";
import { activeUser } from "./accounts.js";

const secretFields = "+refreshToken +accessToken";

/* ── OAuth state ─────────────────────────────────────────────────────── */

export function saveState(doc) {
  return OAuthState.create(doc);
}
/** Single use: the state is deleted as it is read. */
export function takeState(stateHash) {
  return OAuthState.findOneAndDelete({ stateHash }).lean();
}
export function authSessionActive(id, userId, now) {
  return AuthSession.exists({
    _id: id,
    userId,
    revokedAt: null,
    expiresAt: { $gt: now },
  });
}
export function activeAccount(userId) {
  return User.findOne({ _id: userId, ...activeUser })
    .select("name role")
    .lean();
}

/* ── Connections ────────────────────────────────────────────────────── */

export function connectionFor(userId, withSecrets = false) {
  const q = GoogleConnection.findOne({ userId });
  return (withSecrets ? q.select(secretFields) : q).lean();
}
/** Keep calendar/task-list IDs when someone reconnects, so nothing is duplicated. */
export function upsertConnection(userId, set) {
  return GoogleConnection.findOneAndUpdate(
    { userId },
    { $set: set, $unset: { lastError: 1 } },
    { upsert: true, returnDocument: "after" },
  ).lean();
}
export function updateConnection(userId, set) {
  return GoogleConnection.updateOne({ userId }, { $set: set });
}
export function deleteConnection(userId) {
  return GoogleConnection.deleteOne({ userId });
}
/** Connections (any status) of these users that have the given service. */
export function connectionsWith(userIds, service) {
  return GoogleConnection.find({ userId: { $in: userIds }, [service]: true })
    .select("userId status")
    .lean();
}
export function pollableConnections() {
  return GoogleConnection.find({
    tasks: true,
    status: "connected",
    taskListId: { $type: "string" },
  })
    .select(secretFields)
    .lean();
}

/* ── Mappings ───────────────────────────────────────────────────────── */

/** Mark these (user, record) pairs as needing a sync; creates the mapping if new. */
/**
 * `force` re-sends even if nothing changed on the school side (e.g. to undo an
 * edit made in Google).
 */
export async function markPending(
  rows,
  now = new Date(),
  { force = false } = {},
) {
  if (!rows.length) return 0;
  const result = await ExternalMapping.bulkWrite(
    rows.map(({ userId, kind, entityId }) => ({
      updateOne: {
        filter: { userId, kind, entityId, status: { $ne: "remote_deleted" } },
        update: {
          $set: { status: "pending", nextAttemptAt: now, attempts: 0 },
          $setOnInsert: { userId, kind, entityId },
          ...(force ? { $unset: { syncedHash: 1 } } : {}),
        },
        upsert: true,
      },
    })),
    { ordered: false },
  ).catch((error) => {
    // A remote_deleted row makes the upsert collide on the unique index: the
    // student deleted that task in Google, so it is left alone (not an error).
    if (error?.code === 11000 || error?.writeErrors)
      return error.result ?? null;
    throw error;
  });
  return result?.upsertedCount ?? 0;
}
export function leaseMapping(userIds, now, leaseMs) {
  return ExternalMapping.findOneAndUpdate(
    {
      userId: { $in: userIds },
      status: "pending",
      nextAttemptAt: { $lte: now },
      // Free, or held by a worker that stopped before finishing.
      $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }],
    },
    { $set: { leaseUntil: new Date(now.getTime() + leaseMs) } },
    { sort: { nextAttemptAt: 1 }, returnDocument: "after" },
  ).lean();
}
export function saveMapping(id, set, inc) {
  const update = { $set: set, $unset: { leaseUntil: 1 } };
  if (inc) update.$inc = inc;
  return ExternalMapping.updateOne({ _id: id }, update);
}
export function mappingByRemote(userId, remoteId) {
  return ExternalMapping.findOne({ userId, kind: "task", remoteId }).lean();
}
export function mappingsFor(userId, filter = {}) {
  return ExternalMapping.find({ userId, ...filter }).lean();
}
export function deleteMappings(userId) {
  return ExternalMapping.deleteMany({ userId });
}
/** Re-send these mappings in full; `recreate` also forgets the Google object. */
export function resetMappings(userId, filter = {}, { recreate = false } = {}) {
  return ExternalMapping.updateMany(
    { userId, ...filter },
    {
      $set: { status: "pending", nextAttemptAt: new Date(), attempts: 0 },
      $unset: {
        syncedHash: 1,
        ...(recreate
          ? { remoteId: 1, remoteStatus: 1, remoteUpdatedAt: 1 }
          : {}),
      },
    },
  );
}
export async function mappingCounts(userId) {
  const rows = await ExternalMapping.aggregate([
    { $match: { userId } },
    { $group: { _id: "$status", n: { $sum: 1 } } },
  ]);
  return Object.fromEntries(rows.map((r) => [r._id, r.n]));
}
/** Connected users who have mappings waiting (for the worker). */
export async function usersWithPending(now) {
  const ids = await ExternalMapping.distinct("userId", {
    status: "pending",
    nextAttemptAt: { $lte: now },
  });
  if (!ids.length) return [];
  const live = await GoogleConnection.find({
    userId: { $in: ids },
    status: "connected",
  })
    .select("userId")
    .lean();
  return live.map((c) => c.userId);
}

/* ── School records ─────────────────────────────────────────────────── */

export function studentOfUser(userId) {
  return Student.findOne({ userId }).select("classId").lean();
}
export function parentLinksOf(userId) {
  return Parent.findOne({ userId }).select("linkedStudentIds").lean();
}
export function studentsByIds(ids) {
  return Student.find({ _id: { $in: ids } })
    .select("classId userId")
    .lean();
}
/** Students in a class with active accounts (ids and user ids). */
export async function classStudents(classId) {
  const rows = await Student.find({ classId })
    .select("userId")
    .populate({ path: "userId", select: "_id", match: activeUser })
    .lean();
  return rows
    .filter((s) => s.userId)
    .map((s) => ({ _id: s._id, userId: s.userId._id }));
}
export function parentsOfStudents(studentIds) {
  return Parent.find({ linkedStudentIds: { $in: studentIds } })
    .select("userId linkedStudentIds")
    .lean();
}
export function sessionsForClasses(classIds, from, to) {
  return ClassSession.find({
    classId: { $in: classIds },
    endsAt: { $gt: from },
    startsAt: { $lt: to },
  })
    .select("_id")
    .lean();
}
export function activeHomeworkForClass(classId, dueAfter) {
  return Homework.find({ classId, status: "active", dueAt: { $gt: dueAfter } })
    .select("_id")
    .lean();
}
export function progressRow(homeworkId, studentId) {
  return HomeworkProgress.findOne({ homeworkId, studentId }).lean();
}
