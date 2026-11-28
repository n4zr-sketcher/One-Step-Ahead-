import { z } from "zod";
import { subjects } from "../models/school.js";
import { isDateKey } from "../utils/schoolTime.js";
import { objectId } from "./account.js";

const dateKey = z.string().refine(isDateKey);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const title = z.string().trim().min(1).max(120);
const description = z.string().trim().max(2000);
const version = z.number().int().min(1);

export const homeworkCreate = z.strictObject({
  classId: objectId,
  subjectCode: z.enum(Object.keys(subjects)),
  title,
  description: description.optional().default(""),
  dueDate: dateKey,
  dueTime: clock.optional(),
  sessionId: objectId.optional(),
});

// null clears the optional due time or session link.
export const homeworkEdit = z
  .strictObject({
    version,
    title: title.optional(),
    description: description.optional(),
    dueDate: dateKey.optional(),
    dueTime: clock.nullable().optional(),
    sessionId: objectId.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 1);

export const homeworkRemove = z.strictObject({ version });

export const progressChange = z.strictObject({
  status: z.enum(["pending", "completed"]),
  version: z.number().int().min(0),
});

export const homeworkListQuery = z.strictObject({
  status: z.enum(["all", "pending", "overdue", "completed"]).optional(),
  studentId: objectId.optional(),
});

export const homeworkReadQuery = z.strictObject({
  studentId: objectId.optional(),
});
