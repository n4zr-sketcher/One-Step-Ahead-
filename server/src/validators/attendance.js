import { z } from "zod";
import { attendanceStatuses } from "../models/attendance.js";
import { isDateKey } from "../utils/schoolTime.js";
import { objectId } from "./account.js";

const dateKey = z.string().refine(isDateKey);
// Either a daily register (classId + date) or a session register (sessionId).
const target = (v) =>
  v.sessionId ? !v.classId && !v.date : Boolean(v.classId && v.date);

const targetFields = {
  classId: objectId.optional(),
  date: dateKey.optional(),
  sessionId: objectId.optional(),
};

export const rosterQuery = z.strictObject(targetFields).refine(target);

export const rosterSave = z
  .strictObject({
    ...targetFields,
    entries: z
      .array(
        z.strictObject({
          studentId: objectId,
          status: z.enum(attendanceStatuses),
          version: z.number().int().min(0),
        }),
      )
      .min(1)
      .max(200),
    reason: z.string().trim().max(300).optional().default(""),
  })
  .refine(target);

export const summaryQuery = z.strictObject({
  from: dateKey,
  to: dateKey,
  studentId: objectId.optional(),
});

export const classSummaryQuery = z.strictObject({
  classId: objectId,
  from: dateKey,
  to: dateKey,
});
