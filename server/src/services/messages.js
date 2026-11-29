import mongoose from "mongoose";
import { subjects } from "../models/school.js";
import { audit, enqueue } from "../repositories/sessions.js";
import {
  findAnnouncements,
  insertAnnouncement,
} from "../repositories/messages.js";
import { studentRecords } from "../repositories/accounts.js";
import { authorizedAssignment, children } from "./profile.js";

function view(a) {
  return {
    id: String(a._id),
    title: a.title,
    body: a.body,
    audience: a.audience,
    important: a.important,
    subjectCode: a.subjectCode,
    subjectName: subjects[a.subjectCode],
    schoolClass: a.classId?._id
      ? {
          id: String(a.classId._id),
          grade: a.classId.grade,
          section: a.classId.section,
        }
      : null,
    teacherName: a.teacherUserId?.name ?? null,
    createdAt: a.createdAt,
  };
}

/** A teacher posts to one of their own class–subject assignments. */
export async function postAnnouncement(user, input) {
  await authorizedAssignment(user, input.classId, input.subjectCode);
  const id = await mongoose.connection.transaction(async (session) => {
    const a = await insertAnnouncement(
      {
        ...input,
        classId: new mongoose.Types.ObjectId(input.classId),
        teacherUserId: user._id,
      },
      session,
    );
    if (a.important)
      await enqueue(
        [
          {
            type: "message.announcement",
            operationKey: "message.announcement:" + a._id + ":" + a.version,
            entityType: "announcement",
            entityId: a._id,
            entityVersion: a.version,
            payload: { announcementId: String(a._id), classId: input.classId },
          },
        ],
        session,
      );
    await audit(
      {
        userId: user._id,
        operation: "announcement.create",
        entityType: "announcement",
        entityId: a._id,
        fields: ["title", "body", "audience", "important"],
      },
      session,
    );
    return a._id;
  });
  const [saved] = await findAnnouncements({ _id: id }, 1);
  return view(saved);
}

/** Teachers see what they sent; students and parents see their classes' messages. */
export async function listAnnouncements(user) {
  if (user.role === "teacher")
    return (await findAnnouncements({ teacherUserId: user._id })).map(view);
  if (user.role === "student") {
    const [me] = await studentRecords({ userId: user._id });
    if (!me?.classId) return [];
    return (
      await findAnnouncements({
        classId: me.classId._id,
        audience: { $in: ["everyone", "students"] },
      })
    ).map(view);
  }
  const kids = await children(user);
  const classIds = [...new Set(kids.map((k) => k.schoolClass.id))];
  if (!classIds.length) return [];
  return (
    await findAnnouncements({
      classId: { $in: classIds.map((id) => new mongoose.Types.ObjectId(id)) },
      audience: { $in: ["everyone", "parents"] },
    })
  ).map(view);
}
