import mongoose from "mongoose";
import { subjects } from "../models/school.js";
import { assessmentCategories } from "../models/results.js";
import { publishedForClass } from "../repositories/results.js";
import { children, profile } from "./profile.js";
import {
  assessmentResult,
  resultPolicy,
  round1,
  weightedTotal,
} from "../utils/results.js";
import { HttpError } from "../utils/http.js";

const { ObjectId } = mongoose.Types;

async function targetStudent(user, studentId) {
  if (user.role === "student") {
    if (studentId) throw new HttpError(422, "invalid_input");
    return (await profile(user)).enrollment;
  }
  if (user.role === "parent")
    return (await children(user, studentId))[0] ?? null;
  throw new HttpError(403, "forbidden");
}

/** One student's rows, built only from published snapshots. */
async function publishedRows(student) {
  const rows = await publishedForClass(new ObjectId(student.schoolClass.id));
  return rows
    .map((a) => {
      const p = a.published;
      const mine = p.marks.find((m) => String(m.studentId) === student.id);
      return {
        id: String(a._id),
        subjectCode: a.subjectCode,
        category: p.category,
        categoryLabel: assessmentCategories[p.category],
        name: p.name,
        date: p.date,
        maxMarks: p.maxMarks,
        passMarks: p.passMarks,
        publishedAt: p.at.toISOString(),
        score: mine?.score ?? null,
        absent: Boolean(mine?.absent),
      };
    })
    .sort((x, y) => x.date.localeCompare(y.date) || x.id.localeCompare(y.id));
}

export async function results(user, { studentId }, config) {
  const student = await targetStudent(user, studentId);
  const policy = resultPolicy(config);
  const publicPolicy = {
    passPercent: policy.passPercent,
    absent: policy.absent,
    gradeScale: policy.gradeScale,
  };
  if (!student) return { student: null, policy: publicPolicy };
  const rows = await publishedRows(student);
  const detailed = rows.map((r) => ({
    id: r.id,
    subjectCode: r.subjectCode,
    category: r.category,
    categoryLabel: r.categoryLabel,
    name: r.name,
    date: r.date,
    maxMarks: r.maxMarks,
    passMarks: r.passMarks,
    publishedAt: r.publishedAt,
    ...assessmentResult(r, policy),
  }));
  const bySubject = Object.keys(subjects)
    .map((code) => {
      const mine = rows.filter((r) => r.subjectCode === code);
      if (!mine.length) return null;
      return {
        code,
        name: subjects[code],
        assessments: detailed.filter((d) => d.subjectCode === code),
        total: weightedTotal(mine, policy),
      };
    })
    .filter(Boolean);
  const overall = weightedTotal(rows, policy);
  return {
    student,
    policy: publicPolicy,
    subjects: bySubject,
    overall: {
      ...overall,
      allSubjectsPassed: bySubject.every((s) => s.total.passed !== false),
    },
    trend: detailed
      .filter((d) => d.status === "scored")
      .map((d) => ({
        id: d.id,
        date: d.date,
        name: d.name,
        subjectCode: d.subjectCode,
        percentage: d.percentage,
      })),
  };
}

export async function reportCard(user, query, config, now) {
  const data = await results(user, query, config);
  return { ...data, generatedAt: now.toISOString() };
}

/** Latest published marks for a dashboard (no grading policy needed). */
export async function recentResults(student, limit = 3) {
  const rows = await publishedRows(student);
  return rows
    .sort((x, y) => y.publishedAt.localeCompare(x.publishedAt))
    .slice(0, limit)
    .map((r) => ({
      id: r.id,
      subjectCode: r.subjectCode,
      subjectName: subjects[r.subjectCode],
      name: r.name,
      date: r.date,
      maxMarks: r.maxMarks,
      score: r.score,
      absent: r.absent,
      percentage:
        r.score === null ? null : round1((r.score / r.maxMarks) * 100),
    }));
}
