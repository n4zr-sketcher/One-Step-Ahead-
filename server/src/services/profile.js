import mongoose from "mongoose";
import { User, subjects } from "../models/school.js";
import { emailCategories } from "../models/notifications.js";
import { AuditLog } from "../models/security.js";
import {
  activeUser,
  accountFields,
  parentLinks,
  publicUser,
  studentRecords,
  teacherAssignments,
} from "../repositories/accounts.js";
import { HttpError, notFound, unauthorized } from "../utils/http.js";
function classView(c) {
  return {
    id: String(c._id),
    grade: c.grade,
    section: c.section,
    academicYear: c.academicYear,
  };
}
function studentView(s) {
  return {
    id: String(s._id),
    name: s.userId.name,
    schoolClass: classView(s.classId),
  };
}
export async function children(user, id) {
  if (user.role !== "parent") throw new HttpError(403, "forbidden");
  const parent = await parentLinks(user._id);
  const ids = parent?.linkedStudentIds || [];
  if (id && !ids.some((link) => link.equals(id))) throw notFound();
  const students = await studentRecords({ _id: id || { $in: ids } });
  return students.filter((s) => s.userId && s.classId).map(studentView);
}
export async function assignments(user) {
  if (user.role !== "teacher") throw new HttpError(403, "forbidden");
  const teacher = await teacherAssignments(user._id);
  return (teacher?.assignments || [])
    .filter((a) => a.classId)
    .map((a) => ({
      schoolClass: classView(a.classId),
      subjectCode: a.subjectCode,
    }));
}
export async function authorizedAssignment(user, classId, code) {
  if (!Object.hasOwn(subjects, code)) throw new HttpError(422, "invalid_input");
  const result = (await assignments(user)).find(
    (a) => a.schoolClass.id === classId && a.subjectCode === code,
  );
  if (!result) throw notFound();
  return result;
}
export async function studentRecord(user, id) {
  if (user.role === "teacher") throw new HttpError(403, "forbidden");
  const list =
    user.role === "parent"
      ? await children(user, id)
      : (await studentRecords({ _id: id, userId: user._id }))
          .filter((s) => s.userId && s.classId)
          .map(studentView);
  if (!list.length) throw notFound();
  return list[0];
}
export function emailPreferences(user) {
  return Object.fromEntries(
    Object.keys(emailCategories).map((k) => [
      k,
      user.emailPreferences?.[k] ?? true,
    ]),
  );
}
export async function profile(user, emailDelivery) {
  const result = {
    ...publicUser(user),
    emailUpdates: user.emailUpdates ?? true,
    inAppUpdates: user.inAppUpdates ?? true,
    emailPreferences: emailPreferences(user),
  };
  // Whether the school can send email at all ("ready", "disabled", "unavailable").
  if (emailDelivery) result.emailDelivery = emailDelivery;
  if (user.role === "teacher") result.assignments = await assignments(user);
  if (user.role === "parent") result.children = await children(user);
  if (user.role === "student") {
    const [s] = await studentRecords({ userId: user._id });
    result.enrollment = s?.userId && s.classId ? studentView(s) : null;
  }
  return result;
}
export async function editProfile(user, changes, emailDelivery) {
  // Topic switches merge into the stored preferences.
  const { emailPreferences: topics, ...rest } = changes;
  const set = { ...rest };
  for (const [k, v] of Object.entries(topics || {}))
    set["emailPreferences." + k] = v;
  const updated = await mongoose.connection.transaction(async (session) => {
    const saved = await User.findOneAndUpdate(
      { _id: user._id, ...activeUser },
      { $set: set },
      { returnDocument: "after", runValidators: true, session },
    ).select(accountFields);
    if (!saved) throw unauthorized();
    await AuditLog.create(
      [
        {
          userId: user._id,
          operation: "profile.update",
          fields: Object.keys(set),
        },
      ],
      { session },
    );
    return saved;
  });
  return profile(updated, emailDelivery);
}
