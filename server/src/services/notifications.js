import { subjects } from "../models/school.js";
import { assessmentCategories } from "../models/results.js";
import { sessionById, findSessions } from "../repositories/sessions.js";
import { homeworkById } from "../repositories/homework.js";
import { assessmentById } from "../repositories/results.js";
import { findRecords } from "../repositories/attendance.js";
import { announcementById } from "../repositories/messages.js";
import {
  classById,
  homeworkDueBetween,
  parentsOf,
  pendingStudentIds,
  sessionsStartingBetween,
  studentsByIds,
  studentsInClass,
  userName,
} from "../repositories/notifications.js";
import {
  formatDate,
  formatInstant,
  formatTime,
  plain,
  renderEmail,
} from "./emailTemplates.js";

// Addresses that can never receive mail (RFC 2606/6761), e.g. the demo seed's
// example.invalid accounts. Skipping them protects the Gmail quota.
const reserved =
  /(\.(invalid|test|example|localhost|local)|@(example\.(com|net|org)))$/i;
export const undeliverable = (email) => reserved.test(email || "");

/** Does this user accept optional email about this topic? */
export function wantsEmail(user, category) {
  if (category === "security") return true;
  return (
    user.emailUpdates !== false && user.emailPreferences?.[category] !== false
  );
}

const classLabel = (c) =>
  c ? "Class " + c.grade + " " + c.section : "Your class";
const subjectName = (code) => subjects[code] || code;
const monthLabel = (month) =>
  new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(month + "-01T00:00:00Z"));

/**
 * Students plus their linked parents, one entry per user. `kids` lists the
 * students (in the given set) the entry is about: the student themself, or a
 * parent's children. Parents only appear through a verified link.
 */
export async function familiesOf(students, audience = "everyone") {
  const out = [];
  if (audience !== "parents")
    for (const s of students)
      out.push({ user: s.userId, role: "student", kids: [s.userId.name] });
  if (audience !== "students") {
    const byId = new Map(students.map((s) => [String(s._id), s]));
    for (const p of await parentsOf(students.map((s) => s._id))) {
      const kids = p.linkedStudentIds
        .map((id) => byId.get(String(id)))
        .filter(Boolean)
        .map((s) => s.userId.name);
      if (kids.length) out.push({ user: p.userId, role: "parent", kids });
    }
  }
  return out;
}

const listNames = (names) =>
  names.length <= 1
    ? names[0] || ""
    : names.slice(0, -1).join(", ") + " and " + names.at(-1);

export function notificationService(config) {
  const zone = config.SCHOOL_TIMEZONE;
  const link = (section) => config.APP_BASE_URL + "/workspace/" + section;
  const settingsUrl = link("profile");

  /** Build one queued email per family member, honouring preferences. */
  function deliveries(
    families,
    { keyBase, category, event, sourceJobId, build },
  ) {
    return families.map(({ user, role, kids }) => {
      const content = build({ user, role, kids });
      // The bell entry: shown unless the person turned in-app updates off.
      const inApp =
        user.inAppUpdates === false
          ? null
          : {
              key: keyBase + ":" + user._id,
              userId: user._id,
              category,
              event,
              title: plain(content.subject, 200),
              body: plain(content.intro, 500),
              link: new URL(content.action.url).pathname,
            };
      const doc = {
        key: keyBase + ":" + user._id,
        category,
        event,
        userId: user._id,
        to: user.email,
        subject: plain(content.subject, 150),
        sourceJobId,
        status: "pending",
      };
      const skip = !wantsEmail(user, category)
        ? "preference_off"
        : undeliverable(user.email)
          ? "undeliverable_address"
          : null;
      if (skip) return { ...doc, status: "skipped", reason: skip, inApp };
      const { html, text } = renderEmail({
        ...content,
        greeting: "Hello " + plain(user.name, 80) + ",",
        footer:
          "You receive this because " +
          (role === "parent"
            ? "your child is enrolled at the school."
            : "you are enrolled at the school.") +
          " You can turn this kind of email off in your profile.",
        settingsUrl,
      });
      return { ...doc, html, text, inApp };
    });
  }

  async function sessionContext(s) {
    const [schoolClass, teacher] = await Promise.all([
      classById(s.classId),
      userName(s.teacherUserId),
    ]);
    return { schoolClass, teacher };
  }
  const sessionRows = (s, ctx, when) => [
    ["Subject", subjectName(s.subjectCode)],
    ["Class", classLabel(ctx.schoolClass)],
    ["Topic", s.topic],
    ["Date", when?.date ?? formatDate(s.date)],
    [
      "Time",
      when?.time ?? formatTime(s.startTime) + " – " + formatTime(s.endTime),
    ],
    ["Teacher", ctx.teacher?.name],
  ];

  /* ── Outbox job handlers. Each returns delivery documents (maybe none). ── */

  const handlers = {
    async "session.created"(job, now) {
      const s = await sessionById(job.payload.sessionId);
      if (!s || s.status !== "scheduled" || s.startsAt <= now) return [];
      let keyBase = job.operationKey;
      let when;
      if (s.recurrenceId) {
        // A weekly series is one email, not one per week.
        const series = await findSessions({
          recurrenceId: s.recurrenceId,
          status: "scheduled",
        });
        keyBase = "session.created:series:" + s.recurrenceId;
        if (series.length > 1)
          when = {
            date:
              "Every " +
              formatDate(series[0].date).split(",")[0] +
              ", " +
              formatDate(series[0].date) +
              " to " +
              formatDate(series.at(-1).date) +
              " (" +
              series.length +
              " classes)",
          };
      }
      const ctx = await sessionContext(s);
      return deliveries(await familiesOf(await studentsInClass(s.classId)), {
        keyBase,
        category: "sessions",
        event: job.type,
        sourceJobId: job._id,
        build: () => ({
          subject: "New class: " + subjectName(s.subjectCode) + " – " + s.topic,
          title: "A new class has been scheduled",
          intro:
            "Your teacher has scheduled a new " +
            subjectName(s.subjectCode) +
            " class.",
          details: sessionRows(s, ctx, when),
          action: { label: "View details", url: link("sessions") },
        }),
      });
    },
    async "session.updated"(job, now) {
      if (!job.payload.rescheduled) return [];
      const s = await sessionById(job.payload.sessionId);
      if (!s || s.version !== job.entityVersion) return null; // superseded
      if (s.status !== "scheduled" || s.startsAt <= now) return [];
      const ctx = await sessionContext(s);
      const p = job.payload.previous;
      return deliveries(await familiesOf(await studentsInClass(s.classId)), {
        keyBase: job.operationKey,
        category: "sessions",
        event: job.type,
        sourceJobId: job._id,
        build: () => ({
          subject:
            "Class moved: " + subjectName(s.subjectCode) + " – " + s.topic,
          title: "A class has been rescheduled",
          intro:
            "The time of a " +
            subjectName(s.subjectCode) +
            " class has changed.",
          details: [
            ...sessionRows(s, ctx).map(([l, v]) => [
              l === "Date" ? "New date" : l === "Time" ? "New time" : l,
              v,
            ]),
            [
              "Was",
              p
                ? formatDate(p.date) +
                  ", " +
                  formatTime(p.startTime) +
                  " – " +
                  formatTime(p.endTime)
                : "",
            ],
          ],
          action: { label: "View details", url: link("sessions") },
        }),
      });
    },
    async "session.cancelled"(job) {
      const s = await sessionById(job.payload.sessionId);
      if (!s || s.status !== "cancelled") return [];
      const ctx = await sessionContext(s);
      return deliveries(await familiesOf(await studentsInClass(s.classId)), {
        keyBase: job.operationKey,
        category: "sessions",
        event: job.type,
        sourceJobId: job._id,
        build: () => ({
          subject:
            "Class cancelled: " + subjectName(s.subjectCode) + " – " + s.topic,
          title: "A class has been cancelled",
          intro:
            "This " +
            subjectName(s.subjectCode) +
            " class will not take place.",
          details: [...sessionRows(s, ctx), ["Reason", s.cancelReason]],
          action: { label: "View details", url: link("sessions") },
        }),
      });
    },
    async "homework.created"(job, now) {
      return homeworkEmail(job, now, "new");
    },
    async "homework.updated"(job, now) {
      return homeworkEmail(job, now, "updated");
    },
    async "attendance.absent"(job) {
      const [record] = await findRecords({ _id: job.entityId });
      if (
        !record ||
        record.status !== "absent" ||
        record.version !== job.entityVersion
      )
        return null; // corrected since
      const students = await studentsByIds([record.studentId]);
      return deliveries(await familiesOf(students), {
        keyBase: job.operationKey,
        category: "attendance",
        event: job.type,
        sourceJobId: job._id,
        build: ({ role, kids }) => ({
          subject:
            (role === "parent" ? kids[0] + " was" : "You were") +
            " marked absent on " +
            formatDate(record.date),
          title: "Absence recorded",
          intro:
            (role === "parent" ? kids[0] + " was" : "You were") +
            " marked absent today. If this is a mistake, please contact the class teacher.",
          details: [["Date", formatDate(record.date)]],
          action: { label: "View details", url: link("attendance") },
        }),
      });
    },
    async "attendance.low"(job) {
      const { studentId, month, percentage } = job.payload;
      const students = await studentsByIds([studentId]);
      return deliveries(await familiesOf(students), {
        keyBase: job.operationKey,
        category: "attendance",
        event: job.type,
        sourceJobId: job._id,
        build: ({ role, kids }) => ({
          subject:
            "Attendance below " +
            config.ATTENDANCE_LOW_THRESHOLD +
            "% for " +
            monthLabel(month),
          title: "Low attendance warning",
          intro:
            (role === "parent" ? kids[0] + "'s" : "Your") +
            " attendance this month is below the school's guideline of " +
            config.ATTENDANCE_LOW_THRESHOLD +
            "%. Regular attendance helps students keep up with their classes.",
          details: [
            ["Month", monthLabel(month)],
            ["Attendance", Math.round(percentage * 10) / 10 + "%"],
          ],
          action: { label: "View attendance", url: link("attendance") },
        }),
      });
    },
    async "results.published"(job) {
      return resultsEmail(job, false);
    },
    async "results.corrected"(job) {
      return resultsEmail(job, true);
    },
    async "message.announcement"(job) {
      const a = await announcementById(job.payload.announcementId);
      if (!a || !a.important) return [];
      const [schoolClass, teacher] = await Promise.all([
        classById(a.classId),
        userName(a.teacherUserId),
      ]);
      const families = await familiesOf(
        await studentsInClass(a.classId),
        a.audience,
      );
      return deliveries(families, {
        keyBase: job.operationKey,
        category: "messages",
        event: job.type,
        sourceJobId: job._id,
        build: () => ({
          subject: "Important: " + a.title,
          title: a.title,
          intro:
            (teacher?.name || "Your teacher") + " sent an important message.",
          details: [
            ["Subject", subjectName(a.subjectCode)],
            ["Class", classLabel(schoolClass)],
            ["Sent", formatInstant(a.createdAt, zone)],
          ],
          message: a.body,
          action: { label: "Open messages", url: link("messages") },
        }),
      });
    },
  };

  async function homeworkEmail(job, now, kind) {
    const hw = await homeworkById(job.payload.homeworkId);
    if (!hw) return [];
    if (hw.version !== job.entityVersion && kind === "updated") return null;
    if (hw.status !== "active" || hw.dueAt <= now) return [];
    const schoolClass = await classById(hw.classId);
    return deliveries(await familiesOf(await studentsInClass(hw.classId)), {
      keyBase: job.operationKey,
      category: "homework",
      event: job.type,
      sourceJobId: job._id,
      build: () => ({
        subject:
          (kind === "new" ? "New homework: " : "Homework updated: ") +
          subjectName(hw.subjectCode) +
          " – " +
          hw.title,
        title: kind === "new" ? "New homework" : "Homework updated",
        intro:
          kind === "new"
            ? "New " + subjectName(hw.subjectCode) + " homework has been set."
            : "The teacher changed this " +
              subjectName(hw.subjectCode) +
              " homework. Please check the details.",
        details: [
          ["Subject", subjectName(hw.subjectCode)],
          ["Class", classLabel(schoolClass)],
          ["Homework", hw.title],
          [
            "Due",
            formatDate(hw.dueDate) +
              (hw.dueTime ? ", " + formatTime(hw.dueTime) : ""),
          ],
        ],
        action: { label: "View details", url: link("homework") },
      }),
    });
  }

  async function resultsEmail(job, corrected) {
    const a = await assessmentById(job.payload.assessmentId);
    const snap = a?.published;
    if (!snap) return [];
    if (snap.version !== job.entityVersion) return null;
    const schoolClass = await classById(a.classId);
    // Marks stay in the app; the email only says results are ready.
    return deliveries(await familiesOf(await studentsInClass(a.classId)), {
      keyBase: job.operationKey,
      category: "results",
      event: job.type,
      sourceJobId: job._id,
      build: ({ role, kids }) => ({
        subject:
          (corrected ? "Marks updated: " : "Results published: ") +
          subjectName(a.subjectCode) +
          " – " +
          snap.name,
        title: corrected ? "Published marks were updated" : "Results are ready",
        intro:
          (corrected
            ? "The teacher corrected the published marks for this assessment. "
            : "Results for this assessment are now available. ") +
          (role === "parent"
            ? "Sign in to see " + listNames(kids) + "'s marks."
            : "Sign in to see your marks."),
        details: [
          ["Subject", subjectName(a.subjectCode)],
          ["Class", classLabel(schoolClass)],
          ["Assessment", snap.name],
          ["Type", assessmentCategories[snap.category] || snap.category],
          ["Date", formatDate(snap.date)],
        ],
        action: { label: "View results", url: link("results") },
      }),
    });
  }

  /** Delivery documents for one outbox job; null means a newer job replaces it. */
  async function forJob(job, now) {
    const handler = handlers[job.type];
    return handler ? handler(job, now) : [];
  }

  /* ── Scheduled reminders ───────────────────────────────────────────── */

  async function reminders(now) {
    const out = [];
    const hours = (h) => h * 3600 * 1000;
    if (config.SESSION_REMINDER_HOURS > 0) {
      const lead = hours(config.SESSION_REMINDER_HOURS);
      for (const s of await sessionsStartingBetween(
        now,
        new Date(now.getTime() + lead),
      )) {
        // Families told about this class inside the window already know.
        if (s.updatedAt && s.updatedAt.getTime() >= s.startsAt.getTime() - lead)
          continue;
        const ctx = await sessionContext(s);
        out.push(
          ...deliveries(await familiesOf(await studentsInClass(s.classId)), {
            keyBase: "reminder.session:" + s._id + ":" + s.startsAt.getTime(),
            category: "sessions",
            event: "reminder.session",
            build: () => ({
              subject:
                "Reminder: " +
                subjectName(s.subjectCode) +
                " class on " +
                formatInstant(s.startsAt, zone),
              title: "Upcoming class",
              intro:
                "This is a reminder about your upcoming " +
                subjectName(s.subjectCode) +
                " class.",
              details: sessionRows(s, ctx),
              action: { label: "View details", url: link("sessions") },
            }),
          }),
        );
      }
    }
    if (config.HOMEWORK_REMINDER_HOURS > 0) {
      const lead = hours(config.HOMEWORK_REMINDER_HOURS);
      for (const hw of await homeworkDueBetween(
        now,
        new Date(now.getTime() + lead),
      )) {
        if (hw.updatedAt && hw.updatedAt.getTime() >= hw.dueAt.getTime() - lead)
          continue;
        const pending = await pendingStudentIds(hw._id);
        if (!pending.length) continue;
        const schoolClass = await classById(hw.classId);
        out.push(
          ...deliveries(await familiesOf(await studentsByIds(pending)), {
            keyBase: "reminder.homework:" + hw._id + ":" + hw.dueAt.getTime(),
            category: "homework",
            event: "reminder.homework",
            build: ({ role, kids }) => ({
              subject:
                "Homework due soon: " +
                subjectName(hw.subjectCode) +
                " – " +
                hw.title,
              title: "Homework due soon",
              intro:
                role === "parent"
                  ? listNames(kids) + " still has this homework to finish."
                  : "You still have this homework to finish.",
              details: [
                ["Subject", subjectName(hw.subjectCode)],
                ["Class", classLabel(schoolClass)],
                ["Homework", hw.title],
                ["Due", formatInstant(hw.dueAt, zone)],
              ],
              action: { label: "View homework", url: link("homework") },
            }),
          }),
        );
      }
    }
    return out;
  }

  return { forJob, reminders };
}
