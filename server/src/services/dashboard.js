import mongoose from "mongoose";
import { subjects } from "../models/school.js";
import {
  activeStudentCounts,
  subjectCatalogue,
  teachersForClasses,
} from "../repositories/school.js";
import { assignments, children, profile } from "./profile.js";
import { upcoming, visibleFilter } from "./sessions.js";
import { homeworkDue } from "./homework.js";
import { recentResults } from "./results.js";
import { HttpError } from "../utils/http.js";

const subjectOrder = Object.keys(subjects);
const byCatalogue = (a, b) =>
  subjectOrder.indexOf(a.code) - subjectOrder.indexOf(b.code);

/** The fixed five-subject catalogue, read from MongoDB and limited to known codes. */
export async function catalogue() {
  const rows = await subjectCatalogue();
  return rows
    .filter((s) => Object.hasOwn(subjects, s.code))
    .map((s) => ({ code: s.code, name: s.name }))
    .sort(byCatalogue);
}

const objectIds = (ids) => ids.map((id) => new mongoose.Types.ObjectId(id));

/** Subjects taught in each class with the assigned teacher's name (or null). */
async function classSubjects(classIds) {
  const teachers = await teachersForClasses(objectIds(classIds));
  const result = new Map(
    classIds.map((id) => [
      id,
      subjectOrder.map((code) => ({
        code,
        name: subjects[code],
        teacher: null,
      })),
    ]),
  );
  for (const t of teachers) {
    if (!t.userId) continue;
    for (const a of t.assignments) {
      const list = result.get(String(a.classId));
      const entry = list?.find((s) => s.code === a.subjectCode);
      if (entry && !entry.teacher) entry.teacher = t.userId.name;
    }
  }
  return result;
}

async function teacherDashboard(user, now) {
  const list = await assignments(user);
  const classIds = [...new Set(list.map((a) => a.schoolClass.id))];
  const counts = await activeStudentCounts(objectIds(classIds));
  const classes = classIds.map((id) => {
    const own = list.filter((a) => a.schoolClass.id === id);
    return {
      ...own[0].schoolClass,
      studentCount: counts.get(id) || 0,
      subjects: own
        .map((a) => ({ code: a.subjectCode, name: subjects[a.subjectCode] }))
        .sort(byCatalogue),
    };
  });
  return {
    classes,
    totals: {
      classes: classes.length,
      subjects: new Set(list.map((a) => a.subjectCode)).size,
      assignments: list.length,
      students: classes.reduce((sum, c) => sum + c.studentCount, 0),
    },
    upcomingSessions: await upcoming(await visibleFilter(user), now),
  };
}

async function learnerView(students, now) {
  const map = await classSubjects([
    ...new Set(students.map((s) => s.schoolClass.id)),
  ]);
  return Promise.all(
    students.map(async (s) => ({
      ...s,
      subjects: map.get(s.schoolClass.id) || [],
      upcomingSessions: await upcoming(
        { classId: new mongoose.Types.ObjectId(s.schoolClass.id) },
        now,
      ),
      homeworkDue: await homeworkDue(s, now),
      recentResults: await recentResults(s),
    })),
  );
}

async function studentDashboard(user, now) {
  const { enrollment } = await profile(user);
  if (!enrollment) return { student: null };
  const [student] = await learnerView([enrollment], now);
  return { student };
}

async function parentDashboard(user, now) {
  return { children: await learnerView(await children(user), now) };
}

const builders = {
  teacher: teacherDashboard,
  student: studentDashboard,
  parent: parentDashboard,
};

/** Role-scoped overview. Each builder only reads records the account may see. */
export async function dashboard(user, now = new Date()) {
  const build = builders[user.role];
  if (!build) throw new HttpError(403, "forbidden");
  return { role: user.role, ...(await build(user, now)) };
}
