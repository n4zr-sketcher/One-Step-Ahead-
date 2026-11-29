import { User, Student, Teacher, Parent } from "../models/school.js";
import { AuthSession } from "../models/security.js";
export const activeUser = { active: { $ne: false } };
export const accountFields =
  "_id name email role emailUpdates emailPreferences inAppUpdates";
export function accountById(id) {
  return User.findOne({ _id: id, ...activeUser }).select(accountFields);
}
export function credentialsByEmail(email) {
  return User.findOne({ email, ...activeUser }).select(
    accountFields + " +passwordHash",
  );
}
export function publicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
  };
}
export const currentFamily = (id, userId) => ({
  _id: id,
  userId,
  revokedAt: null,
  expiresAt: { $gt: new Date() },
});
export function sessionActive(claims) {
  return AuthSession.exists(currentFamily(claims.sid, claims.sub));
}
export function teacherAssignments(userId) {
  return Teacher.findOne({ userId })
    .select("assignments")
    .populate("assignments.classId", "grade section academicYear")
    .lean();
}
export function studentRecords(filter) {
  return Student.find(filter)
    .select("classId userId")
    .populate("classId", "grade section academicYear")
    .populate("userId", "name")
    .sort("_id")
    .lean();
}
export function parentLinks(userId) {
  return Parent.findOne({ userId }).select("linkedStudentIds").lean();
}
