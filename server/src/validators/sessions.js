import { z } from "zod";
import { subjects } from "../models/school.js";
import { isDateKey } from "../utils/schoolTime.js";
import { objectId } from "./account.js";

const dateKey = z.string().refine(isDateKey);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const topic = z.string().trim().min(1).max(120);
const description = z.string().trim().max(1000);
const version = z.number().int().min(1);

export const sessionCreate = z.strictObject({
  classId: objectId,
  subjectCode: z.enum(Object.keys(subjects)),
  date: dateKey,
  startTime: clock,
  endTime: clock,
  topic,
  description: description.optional().default(""),
  repeatWeeks: z.number().int().min(0).max(12).optional().default(0),
});

export const sessionEdit = z
  .strictObject({
    version,
    topic: topic.optional(),
    description: description.optional(),
    date: dateKey.optional(),
    startTime: clock.optional(),
    endTime: clock.optional(),
  })
  .refine((v) => Object.keys(v).length > 1);

export const sessionCancel = z.strictObject({
  version,
  reason: z.string().trim().max(300).optional().default(""),
});

export const sessionRange = z.strictObject({
  from: dateKey,
  to: dateKey,
  studentId: objectId.optional(),
});
