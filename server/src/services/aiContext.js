// Authorized, minimized school data for the AI assistant. Built only through
// the same services the app's pages use, so role and record checks apply.
// No student names, emails or IDs are included.
import { listHomework } from "./homework.js";
import { listSessions } from "./sessions.js";
import { classSummary } from "./attendance.js";
import { listAnnouncements } from "./messages.js";
import { authorizedAssignment } from "./profile.js";
import { addDays, zoneParts } from "../utils/schoolTime.js";
import { formatDate, formatTime } from "./emailTemplates.js";

const clip = (text, max) => {
  const t = String(text || "").trim();
  return t.length > max ? t.slice(0, max) + "…" : t;
};
const when = (date, time) =>
  formatDate(date) + (time ? ", " + formatTime(time) : "");
const classText = (c) => (c?.grade ? "Class " + c.grade + " " + c.section : "");

function homeworkRecords(rows, teacherView) {
  return rows
    .slice()
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
    .slice(0, 25)
    .map((h, i) => ({
      ref: "H" + (i + 1),
      type: "homework",
      link: "/workspace/homework",
      label: h.subjectName + ": " + h.title,
      data: {
        subject: h.subjectName,
        title: h.title,
        instructions: clip(h.description, 500),
        due: when(h.dueDate, h.dueTime) + (h.dueTime ? "" : " (end of day)"),
        ...(teacherView
          ? {
              students: h.counts.students,
              completed: h.counts.completed,
              stillToDo: h.counts.pending,
              overdue: h.counts.overdue,
            }
          : { myStatus: h.progress.status }),
      },
    }));
}

function sessionRecords(rows) {
  return rows.slice(0, 20).map((s, i) => ({
    ref: "S" + (i + 1),
    type: "class",
    link: "/workspace/sessions",
    label: s.subjectName + ": " + s.topic + " (" + formatDate(s.date) + ")",
    data: {
      subject: s.subjectName,
      topic: s.topic,
      date: formatDate(s.date),
      time: formatTime(s.startTime) + " to " + formatTime(s.endTime),
      status: s.status,
      ...(s.cancelReason ? { cancelReason: clip(s.cancelReason, 200) } : {}),
    },
  }));
}

function messageRecords(rows, since) {
  return rows
    .filter((m) => new Date(m.createdAt) >= since)
    .slice(0, 10)
    .map((m, i) => ({
      ref: "M" + (i + 1),
      type: "teacherMessage",
      link: "/workspace/messages",
      label: m.title,
      data: {
        from: m.teacherName,
        subject: m.subjectName,
        title: m.title,
        message: clip(m.body, 500),
        sent: formatDate(new Date(m.createdAt).toISOString().slice(0, 10)),
        important: m.important,
      },
    }));
}

/** A student's own homework, next two weeks of classes and recent teacher messages. */
export async function studentContext(user, config, now) {
  const today = zoneParts(now, config.SCHOOL_TIMEZONE).date;
  const since = new Date(now.getTime() - 30 * 86400000);
  const [homework, sessions, messages] = await Promise.all([
    listHomework(user, { status: "all" }, now),
    listSessions(user, { from: today, to: addDays(today, 13) }, now),
    listAnnouncements(user),
  ]);
  return {
    scope:
      "your own homework, classes in the next two weeks and recent teacher messages",
    records: [
      ...homeworkRecords(homework, false),
      ...sessionRecords(sessions),
      ...messageRecords(messages, since),
    ],
  };
}

/** One of the teacher's own class–subject assignments, as class-level totals. */
export async function teacherContext(
  user,
  { classId, subjectCode },
  config,
  now,
) {
  const assignment = await authorizedAssignment(user, classId, subjectCode); // 404 if not theirs
  const today = zoneParts(now, config.SCHOOL_TIMEZONE).date;
  const since = new Date(now.getTime() - 30 * 86400000);
  const mine = (x) =>
    x.schoolClass?.id === classId && x.subjectCode === subjectCode;
  const [homework, sessions, messages, attendance] = await Promise.all([
    listHomework(user, { status: "all" }, now),
    listSessions(
      user,
      { from: addDays(today, -6), to: addDays(today, 13) },
      now,
    ),
    listAnnouncements(user),
    classSummary(
      user,
      { classId, from: addDays(today, -29), to: today },
      config,
    ).catch(() => null),
  ]);
  const records = [
    ...homeworkRecords(homework.filter(mine), true),
    ...sessionRecords(sessions.filter(mine)),
    ...messageRecords(messages.filter(mine), since),
  ];
  if (attendance?.markedDays) {
    // Totals only: no student is named.
    const pcts = attendance.students
      .map((s) => s.percentage)
      .filter((p) => p != null);
    records.push({
      ref: "A1",
      type: "attendanceLast30Days",
      link: "/workspace/attendance",
      label: "Attendance, last 30 days",
      data: {
        students: attendance.students.length,
        schoolDaysMarked: attendance.markedDays,
        averageAttendancePercent: pcts.length
          ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) /
            10
          : null,
        studentsBelowThreshold: attendance.students.filter((s) => s.low).length,
        threshold: config.ATTENDANCE_LOW_THRESHOLD,
      },
    });
  }
  return {
    scope:
      classText(assignment.schoolClass) +
      " " +
      assignment.subjectCode +
      ": homework, classes, your messages and attendance totals",
    records,
  };
}
