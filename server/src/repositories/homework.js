import { Homework, HomeworkProgress } from "../models/homework.js";

const withNames = (query) =>
  query
    .populate("classId", "grade section academicYear")
    .populate("teacherUserId", "name");

export function findHomework(filter, sort = { dueAt: 1 }, limit = 0) {
  return withNames(Homework.find(filter).sort(sort).limit(limit)).lean();
}

export function homeworkById(id, session = null) {
  return Homework.findById(id).session(session).lean();
}

export function insertHomework(doc, session) {
  return Homework.create([doc], { session }).then(([saved]) => saved);
}

/** Versioned update: null when the stored version has moved on. */
export function updateHomework(id, version, set, unset, session) {
  const change = { $set: set, $inc: { version: 1 } };
  if (unset.length)
    change.$unset = Object.fromEntries(unset.map((k) => [k, 1]));
  return Homework.findOneAndUpdate({ _id: id, version }, change, {
    returnDocument: "after",
    runValidators: true,
    session,
  }).lean();
}

export function insertProgress(docs, session) {
  return docs.length
    ? HomeworkProgress.insertMany(docs, { session })
    : Promise.resolve([]);
}

export function findProgress(filter, session = null) {
  return HomeworkProgress.find(filter).session(session).lean();
}

/** Versioned progress change; null when the row changed since it was read. */
export function updateProgress(id, version, set, session) {
  return HomeworkProgress.findOneAndUpdate(
    { _id: id, version },
    { $set: set, $inc: { version: 1 } },
    { returnDocument: "after", session },
  ).lean();
}
