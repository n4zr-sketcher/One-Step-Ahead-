import { z } from "zod";
import { subjects } from "../models/school.js";
import { assessmentCategories } from "../models/results.js";
import { isDateKey } from "../utils/schoolTime.js";
import { objectId } from "./account.js";

const dateKey = z.string().refine(isDateKey);
const twoDecimals = (v) => Math.round(v * 100) === v * 100;
const marks = z.number().min(0).max(1000).refine(twoDecimals);
const version = z.number().int().min(1);
const fields = {
  category: z.enum(Object.keys(assessmentCategories)),
  name: z.string().trim().min(1).max(80),
  date: dateKey,
  maxMarks: z.number().int().min(1).max(1000),
  passMarks: marks,
};

export const assessmentCreate = z.strictObject({
  classId: objectId,
  subjectCode: z.enum(Object.keys(subjects)),
  ...fields,
});

export const assessmentEdit = z
  .strictObject({
    version,
    category: fields.category.optional(),
    name: fields.name.optional(),
    date: fields.date.optional(),
    maxMarks: fields.maxMarks.optional(),
    passMarks: fields.passMarks.optional(),
  })
  .refine((v) => Object.keys(v).length > 1);

// score null + absent false clears a student back to "not entered".
export const marksSave = z.strictObject({
  version,
  entries: z
    .array(
      z.strictObject({
        studentId: objectId,
        score: marks.nullable(),
        absent: z.boolean(),
      }),
    )
    .min(1)
    .max(200),
});

export const versionOnly = z.strictObject({ version });

export const assessmentListQuery = z.strictObject({
  classId: objectId.optional(),
  subjectCode: z.enum(Object.keys(subjects)).optional(),
});

export const resultsQuery = z.strictObject({
  studentId: objectId.optional(),
});
