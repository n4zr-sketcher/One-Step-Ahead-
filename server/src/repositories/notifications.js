import mongoose from "mongoose";
import { Parent, SchoolClass, Student, User } from "../models/school.js";
import { OutboxJob } from "../models/outbox.js";
import { ScheduleLock } from "../models/schedule.js";
import { ClassSession } from "../models/schedule.js";
import { Homework, HomeworkProgress } from "../models/homework.js";
import {
  EmailDelivery,
  EmailQuota,
  MailerState,
  Notification,
} from "../models/notifications.js";
import { activeUser } from "./accounts.js";

const contactFields =
  "name email role emailUpdates emailPreferences inAppUpdates";

/* ── Recipients ─────────────────────────────────────────────────────── */

/** Students (with active accounts) by student id or class, with contact fields. */
async function studentsWithUsers(filter) {
  const rows = await Student.find(filter)
    .select("userId classId")
    .populate({ path: "userId", select: contactFields, match: activeUser })
    .lean();
  return rows.filter((s) => s.userId);
}
export const studentsInClass = (classId) => studentsWithUsers({ classId });
export const studentsByIds = (ids) => studentsWithUsers({ _id: { $in: ids } });

/** Active parents linked to any of the students, with the linked ids. */
export async function parentsOf(studentIds) {
  const rows = await Parent.find({ linkedStudentIds: { $in: studentIds } })
    .select("userId linkedStudentIds")
    .populate({ path: "userId", select: contactFields, match: activeUser })
    .lean();
  return rows.filter((p) => p.userId);
}

export function classById(id) {
  return SchoolClass.findById(id).select("grade section academicYear").lean();
}
export function userName(id) {
  return User.findById(id).select("name").lean();
}

/* ── Outbox ─────────────────────────────────────────────────────────── */

/** Claim one due outbox job (or one whose lease expired after a crash). */
export function leaseOutboxJob(now, leaseMs) {
  return OutboxJob.findOneAndUpdate(
    {
      $or: [
        { status: "pending", availableAt: { $lte: now } },
        { status: "processing", leaseUntil: { $lt: now } },
      ],
    },
    {
      $set: {
        status: "processing",
        leaseUntil: new Date(now.getTime() + leaseMs),
      },
      $inc: { attempts: 1 },
    },
    { sort: { availableAt: 1 }, returnDocument: "after" },
  ).lean();
}
export function finishOutboxJob(id, set) {
  return OutboxJob.updateOne(
    { _id: id },
    { $set: set, $unset: { leaseUntil: 1 } },
  );
}

/* ── Deliveries ─────────────────────────────────────────────────────── */

/** Insert deliveries; an existing key is left untouched (idempotency). */
export async function queueDeliveries(docs) {
  if (!docs.length) return 0;
  const result = await EmailDelivery.bulkWrite(
    docs.map((doc) => ({
      updateOne: {
        filter: { key: doc.key },
        update: { $setOnInsert: doc },
        upsert: true,
      },
    })),
    { ordered: false },
  );
  return result.upsertedCount;
}

export function createDelivery(doc) {
  return EmailDelivery.create(doc);
}

export function leaseDelivery(now, leaseMs) {
  return EmailDelivery.findOneAndUpdate(
    {
      $or: [
        {
          status: { $in: ["pending", "retrying"] },
          nextAttemptAt: { $lte: now },
        },
        { status: "processing", leaseUntil: { $lt: now } },
      ],
    },
    {
      $set: {
        status: "processing",
        leaseUntil: new Date(now.getTime() + leaseMs),
      },
    },
    { sort: { nextAttemptAt: 1 }, returnDocument: "after" },
  ).lean();
}

export function updateDelivery(id, set, log, inc = {}) {
  const update = { $set: set, $unset: { leaseUntil: 1 } };
  if (log) update.$push = { log: { $each: [log], $slice: -20 } };
  if (Object.keys(inc).length) update.$inc = inc;
  return EmailDelivery.updateOne({ _id: id }, update);
}

export async function deliveryCounts() {
  const rows = await EmailDelivery.aggregate([
    { $group: { _id: "$status", n: { $sum: 1 } } },
  ]);
  return Object.fromEntries(rows.map((r) => [r._id, r.n]));
}

/* ── In-app notifications ───────────────────────────────────────── */

/** Insert notifications; an existing key is left untouched (idempotency). */
export async function queueNotifications(docs) {
  if (!docs.length) return 0;
  const result = await Notification.bulkWrite(
    docs.map((doc) => ({
      updateOne: {
        filter: { key: doc.key },
        update: { $setOnInsert: doc },
        upsert: true,
      },
    })),
    { ordered: false },
  );
  return result.upsertedCount;
}

export function notificationsFor(
  userId,
  { unreadOnly = false, limit = 50 } = {},
) {
  const filter = { userId };
  if (unreadOnly) filter.readAt = null;
  return Notification.find(filter)
    .select("category event title body link readAt createdAt")
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .lean();
}

export function unreadCount(userId) {
  return Notification.countDocuments({ userId, readAt: null });
}

/** Mark one of the user's notifications read; null when it isn't theirs. */
export async function markRead(userId, id, now) {
  await Notification.updateOne(
    { _id: id, userId, readAt: null },
    { $set: { readAt: now } },
  );
  return Notification.findOne({ _id: id, userId })
    .select("category event title body link readAt createdAt")
    .lean();
}

export function markAllRead(userId, now) {
  return Notification.updateMany(
    { userId, readAt: null },
    { $set: { readAt: now } },
  );
}

/* ── Rolling 24-hour quota ──────────────────────────────────────────── */

const day = 24 * 3600 * 1000;

/**
 * Reserve one send if fewer than `limit` attempts happened in the last 24
 * hours. A lock document serializes reservations across workers.
 * Returns {ok, used, freesAt}.
 */
export async function reserveQuota(now, limit, kind, deliveryId) {
  return mongoose.connection.transaction(async (session) => {
    await ScheduleLock.updateOne(
      { _id: "quota:email" },
      { $inc: { n: 1 } },
      { upsert: true, session },
    );
    const since = new Date(now.getTime() - day);
    const used = await EmailQuota.countDocuments({
      at: { $gt: since },
    }).session(session);
    if (used >= limit) {
      // The slot frees when the oldest counted send leaves the window.
      const skip = used - limit;
      const [oldest] = await EmailQuota.find({ at: { $gt: since } })
        .sort({ at: 1 })
        .skip(skip)
        .limit(1)
        .session(session)
        .lean();
      return {
        ok: false,
        used,
        freesAt: new Date((oldest?.at ?? now).getTime() + day + 1000),
      };
    }
    await EmailQuota.create([{ at: now, kind, deliveryId }], { session });
    return { ok: true, used: used + 1 };
  });
}

export function quotaUsed(now) {
  return EmailQuota.countDocuments({
    at: { $gt: new Date(now.getTime() - day) },
  });
}

/* ── Sender state ───────────────────────────────────────────────────── */

export function mailerState() {
  return MailerState.findById("smtp").lean();
}
export function saveMailerState(set) {
  return MailerState.updateOne(
    { _id: "smtp" },
    { $set: set },
    { upsert: true },
  );
}

/* ── Reminder sources ───────────────────────────────────────────────── */

export function sessionsStartingBetween(from, to) {
  return ClassSession.find({
    status: "scheduled",
    startsAt: { $gt: from, $lte: to },
  }).lean();
}
export function homeworkDueBetween(from, to) {
  return Homework.find({
    status: "active",
    dueAt: { $gt: from, $lte: to },
  }).lean();
}
/** Student ids whose progress on the homework is still pending. */
export async function pendingStudentIds(homeworkId) {
  const rows = await HomeworkProgress.find({ homeworkId, status: "pending" })
    .select("studentId")
    .lean();
  return rows.map((r) => r.studentId);
}
