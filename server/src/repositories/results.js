import { Assessment, Mark } from "../models/results.js";

export function assessmentById(id, session = null) {
  return Assessment.findById(id).session(session).lean();
}

export function findAssessments(filter, limit = 200) {
  return Assessment.find(filter)
    .select("-published.marks")
    .populate("classId", "grade section academicYear")
    .sort({ date: -1, _id: -1 })
    .limit(limit)
    .lean();
}

/** Published snapshots only — draft fields are never loaded for families. */
export function publishedForClass(classId) {
  return Assessment.find({ classId, published: { $exists: true } })
    .select("subjectCode published")
    .lean();
}

export function insertAssessment(doc, session) {
  return Assessment.create([doc], { session }).then(([saved]) => saved);
}

/** Versioned change; null when someone else changed it first. */
export function updateAssessment(id, version, change, session) {
  return Assessment.findOneAndUpdate({ _id: id, version }, change, {
    returnDocument: "after",
    runValidators: true,
    session,
  }).lean();
}

export function deleteAssessment(id, version, session) {
  return Assessment.deleteOne({ _id: id, version }, { session });
}

export function marksFor(assessmentId, session = null) {
  return Mark.find({ assessmentId }).session(session).lean();
}

export async function enteredCounts(assessmentIds) {
  if (!assessmentIds.length) return new Map();
  const rows = await Mark.aggregate([
    { $match: { assessmentId: { $in: assessmentIds } } },
    { $group: { _id: "$assessmentId", n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
}

export function upsertMark(assessmentId, studentId, set, session) {
  return Mark.updateOne(
    { assessmentId, studentId },
    { $set: set },
    { upsert: true, session },
  );
}

export function deleteMarks(filter, session) {
  return Mark.deleteMany(filter, { session });
}
