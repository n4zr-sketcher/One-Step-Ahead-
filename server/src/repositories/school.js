import { Subject, Student, Teacher } from "../models/school.js";

export function subjectCatalogue() {
  return Subject.find().select("-_id code name").lean();
}

/** Active-student counts per class, keyed by class id string. */
export async function activeStudentCounts(classIds) {
  if (!classIds.length) return new Map();
  const rows = await Student.aggregate([
    { $match: { classId: { $in: classIds } } },
    {
      $lookup: {
        from: "users",
        localField: "userId",
        foreignField: "_id",
        as: "user",
        pipeline: [
          { $match: { active: { $ne: false } } },
          { $project: { _id: 1 } },
        ],
      },
    },
    { $match: { "user.0": { $exists: true } } },
    { $group: { _id: "$classId", count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.count]));
}

/** Teachers assigned to any of the given classes, with only their public name. */
export function teachersForClasses(classIds) {
  if (!classIds.length) return Promise.resolve([]);
  return Teacher.find({ "assignments.classId": { $in: classIds } })
    .select("userId assignments")
    .populate({
      path: "userId",
      select: "name",
      match: { active: { $ne: false } },
    })
    .lean();
}
