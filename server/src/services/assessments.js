import mongoose from "mongoose";
import { subjects } from "../models/school.js";
import { assessmentCategories } from "../models/results.js";
import {
  assessmentById,
  deleteAssessment,
  deleteMarks,
  enteredCounts,
  findAssessments,
  insertAssessment,
  marksFor,
  updateAssessment,
  upsertMark,
} from "../repositories/results.js";
import { classRoster } from "../repositories/attendance.js";
import { audit, enqueue } from "../repositories/sessions.js";
import { authorizedAssignment } from "./profile.js";
import { visibleFilter } from "./sessions.js";
import { round1 } from "../utils/results.js";
import { HttpError, notFound } from "../utils/http.js";

const { ObjectId } = mongoose.Types;

const classView = (c) =>
  c?._id
    ? {
        id: String(c._id),
        grade: c.grade,
        section: c.section,
        academicYear: c.academicYear,
      }
    : { id: String(c) };

function baseView(a, schoolClass) {
  return {
    id: String(a._id),
    schoolClass,
    subjectCode: a.subjectCode,
    subjectName: subjects[a.subjectCode],
    category: a.category,
    categoryLabel: assessmentCategories[a.category],
    name: a.name,
    date: a.date,
    maxMarks: a.maxMarks,
    passMarks: a.passMarks,
    version: a.version,
    status: a.published ? "published" : "draft",
    unpublishedChanges: Boolean(a.unpublishedChanges),
    published: a.published
      ? { version: a.published.version, at: a.published.at.toISOString() }
      : null,
  };
}

const sameMark = (a, b) =>
  (a?.score ?? null) === (b?.score ?? null) &&
  Boolean(a?.absent) === Boolean(b?.absent);

/** A teacher's own assessment (current assignment), else 403/404. */
async function owned(user, id) {
  if (user.role !== "teacher") throw new HttpError(403, "forbidden");
  const a = await assessmentById(id);
  if (!a) throw notFound();
  const assignment = await authorizedAssignment(
    user,
    String(a.classId),
    a.subjectCode,
  );
  return { a, schoolClass: assignment.schoolClass };
}

export async function readAssessment(user, id) {
  const { a, schoolClass } = await owned(user, id);
  const [roster, marks] = await Promise.all([
    classRoster(a.classId),
    marksFor(a._id),
  ]);
  const byStudent = new Map(marks.map((m) => [String(m.studentId), m]));
  const students = roster.map((s) => {
    const m = byStudent.get(s.id);
    return {
      ...s,
      score: m?.score ?? null,
      absent: Boolean(m?.absent),
      entered: Boolean(m),
    };
  });
  const scores = students.filter((s) => s.score !== null).map((s) => s.score);
  return {
    ...baseView(a, schoolClass),
    students,
    summary: {
      students: students.length,
      entered: students.filter((s) => s.entered).length,
      absent: students.filter((s) => s.absent).length,
      average: scores.length
        ? round1(scores.reduce((x, y) => x + y, 0) / scores.length)
        : null,
      highest: scores.length ? Math.max(...scores) : null,
      passed: scores.filter((s) => s >= a.passMarks).length,
    },
  };
}

export async function listAssessments(user, { classId, subjectCode }) {
  if (user.role !== "teacher") throw new HttpError(403, "forbidden");
  const scope = await visibleFilter(user);
  if (!scope) return [];
  const filter = { ...scope };
  if (classId) filter.classId = new ObjectId(classId);
  if (subjectCode) filter.subjectCode = subjectCode;
  const rows = await findAssessments(filter);
  const counts = await enteredCounts(rows.map((a) => a._id));
  const rosters = new Map();
  for (const a of rows) {
    const key = String(a.classId._id);
    if (!rosters.has(key)) rosters.set(key, (await classRoster(key)).length);
  }
  return rows.map((a) => ({
    ...baseView(a, classView(a.classId)),
    entered: counts.get(String(a._id)) ?? 0,
    students: rosters.get(String(a.classId._id)),
  }));
}

export async function createAssessment(user, input) {
  await authorizedAssignment(user, input.classId, input.subjectCode);
  if (input.passMarks > input.maxMarks)
    throw new HttpError(422, "invalid_pass_marks");
  const id = await mongoose.connection.transaction(async (session) => {
    const saved = await insertAssessment(
      {
        ...input,
        classId: new ObjectId(input.classId),
        teacherUserId: user._id,
      },
      session,
    );
    await audit(
      {
        userId: user._id,
        operation: "assessment.create",
        entityType: "assessment",
        entityId: saved._id,
        fields: Object.keys(input),
      },
      session,
    );
    return saved._id;
  });
  return readAssessment(user, id);
}

export async function editAssessment(user, id, input) {
  const { a } = await owned(user, id);
  const { version, ...changes } = input;
  const set = {};
  for (const [k, v] of Object.entries(changes)) if (a[k] !== v) set[k] = v;
  const maxMarks = set.maxMarks ?? a.maxMarks;
  const passMarks = set.passMarks ?? a.passMarks;
  if (passMarks > maxMarks) throw new HttpError(422, "invalid_pass_marks");
  if ("maxMarks" in set) {
    const top = Math.max(
      0,
      ...(await marksFor(a._id)).map((m) => m.score ?? 0),
    );
    if (top > maxMarks) throw new HttpError(422, "score_out_of_range");
  }
  if (!Object.keys(set).length) {
    if (a.version !== version) throw new HttpError(409, "version_conflict");
    return readAssessment(user, id);
  }
  await mongoose.connection.transaction(async (session) => {
    const saved = await updateAssessment(
      a._id,
      version,
      { $set: { ...set, unpublishedChanges: true }, $inc: { version: 1 } },
      session,
    );
    if (!saved) throw new HttpError(409, "version_conflict");
    await audit(
      {
        userId: user._id,
        operation: "assessment.update",
        entityType: "assessment",
        entityId: a._id,
        fields: Object.keys(set),
        changes: Object.keys(set).map((k) => ({
          field: k,
          from: a[k],
          to: set[k],
        })),
      },
      session,
    );
  });
  return readAssessment(user, id);
}

export async function saveMarks(user, id, { version, entries }) {
  const { a } = await owned(user, id);
  const roster = new Set((await classRoster(a.classId)).map((s) => s.id));
  const ids = entries.map((e) => e.studentId);
  if (new Set(ids).size !== ids.length)
    throw new HttpError(422, "invalid_input");
  if (ids.some((sid) => !roster.has(sid)))
    throw new HttpError(422, "unknown_student");
  if (entries.some((e) => e.absent && e.score !== null))
    throw new HttpError(422, "invalid_input");
  if (entries.some((e) => e.score !== null && e.score > a.maxMarks))
    throw new HttpError(422, "score_out_of_range");
  await mongoose.connection.transaction(async (session) => {
    const current = await assessmentById(a._id, session);
    if (!current || current.version !== version)
      throw new HttpError(409, "version_conflict");
    const existing = new Map(
      (await marksFor(a._id, session)).map((m) => [String(m.studentId), m]),
    );
    const changes = [];
    for (const e of entries) {
      const before = existing.get(e.studentId) ?? null;
      const clearing = e.score === null && !e.absent;
      if (clearing ? !before : sameMark(before, e)) continue;
      const studentId = new ObjectId(e.studentId);
      if (clearing)
        await deleteMarks({ assessmentId: a._id, studentId }, session);
      else
        await upsertMark(
          a._id,
          studentId,
          { score: e.score, absent: e.absent },
          session,
        );
      changes.push({
        studentId: e.studentId,
        from: before ? { score: before.score, absent: before.absent } : null,
        to: clearing ? null : { score: e.score, absent: e.absent },
      });
    }
    if (!changes.length) return;
    const saved = await updateAssessment(
      a._id,
      version,
      { $set: { unpublishedChanges: true }, $inc: { version: 1 } },
      session,
    );
    if (!saved) throw new HttpError(409, "version_conflict");
    await audit(
      {
        userId: user._id,
        operation: "marks.update",
        entityType: "assessment",
        entityId: a._id,
        fields: ["marks"],
        changes,
      },
      session,
    );
  });
  return readAssessment(user, id);
}

export async function publishAssessment(user, id, { version }, now) {
  const { a } = await owned(user, id);
  if (a.version !== version) throw new HttpError(409, "version_conflict");
  if (a.published && !a.unpublishedChanges)
    throw new HttpError(409, "nothing_to_publish");
  const [roster, marks] = await Promise.all([
    classRoster(a.classId),
    marksFor(a._id),
  ]);
  const byStudent = new Map(marks.map((m) => [String(m.studentId), m]));
  const missing = roster.filter((s) => !byStudent.has(s.id)).length;
  if (missing) throw new HttpError(422, "marks_incomplete", { missing });
  const snapshot = {
    version: (a.published?.version ?? 0) + 1,
    at: now,
    category: a.category,
    name: a.name,
    date: a.date,
    maxMarks: a.maxMarks,
    passMarks: a.passMarks,
    marks: roster.map((s) => {
      const m = byStudent.get(s.id);
      return { studentId: s.id, score: m.score, absent: m.absent };
    }),
  };
  // For a correction, record exactly what families will now see differently.
  const previous = new Map(
    (a.published?.marks ?? []).map((m) => [String(m.studentId), m]),
  );
  const changes = a.published
    ? [
        ...["category", "name", "date", "maxMarks", "passMarks"]
          .filter((k) => a.published[k] !== snapshot[k])
          .map((k) => ({ field: k, from: a.published[k], to: snapshot[k] })),
        ...snapshot.marks
          .filter((m) => !sameMark(previous.get(String(m.studentId)), m))
          .map((m) => {
            const p = previous.get(String(m.studentId));
            return {
              studentId: String(m.studentId),
              from: p ? { score: p.score, absent: p.absent } : null,
              to: { score: m.score, absent: m.absent },
            };
          }),
      ]
    : [];
  const type = a.published ? "results.corrected" : "results.published";
  await mongoose.connection.transaction(async (session) => {
    const saved = await updateAssessment(
      a._id,
      version,
      {
        $set: { published: snapshot, unpublishedChanges: false },
        $inc: { version: 1 },
      },
      session,
    );
    if (!saved) throw new HttpError(409, "version_conflict");
    await audit(
      {
        userId: user._id,
        operation: a.published ? "results.republish" : "results.publish",
        entityType: "assessment",
        entityId: a._id,
        fields: ["published.version:" + snapshot.version],
        changes,
      },
      session,
    );
    await enqueue(
      [
        {
          type,
          operationKey: type + ":" + a._id + ":" + snapshot.version,
          entityType: "assessment",
          entityId: a._id,
          entityVersion: snapshot.version,
          payload: {
            assessmentId: String(a._id),
            classId: String(a.classId),
            subjectCode: a.subjectCode,
          },
        },
      ],
      session,
    );
  });
  return readAssessment(user, id);
}

export async function deleteDraft(user, id, { version }) {
  const { a } = await owned(user, id);
  if (a.published) throw new HttpError(409, "already_published");
  await mongoose.connection.transaction(async (session) => {
    const { deletedCount } = await deleteAssessment(a._id, version, session);
    if (!deletedCount) throw new HttpError(409, "version_conflict");
    await deleteMarks({ assessmentId: a._id }, session);
    await audit(
      {
        userId: user._id,
        operation: "assessment.delete",
        entityType: "assessment",
        entityId: a._id,
        fields: ["name:" + a.name],
      },
      session,
    );
  });
  return { id, deleted: true };
}
