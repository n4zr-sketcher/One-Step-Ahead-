import mongoose from "mongoose";
import { subjects } from "./school.js";

const { Schema } = mongoose;
export const attendanceStatuses = ["present", "absent", "late", "leave"];
const dateKey = { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ };

// Daily register rows and per-session rows share one collection but are kept
// apart by `kind` and separate unique indexes, so they are never double counted.
const attendanceSchema = new Schema(
  {
    kind: { type: String, required: true, enum: ["daily", "session"] },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    classId: {
      type: Schema.Types.ObjectId,
      ref: "SchoolClass",
      required: true,
    },
    date: dateKey,
    sessionId: { type: Schema.Types.ObjectId, ref: "ClassSession" },
    subjectCode: { type: String, enum: Object.keys(subjects) },
    status: { type: String, required: true, enum: attendanceStatuses },
    markedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    version: { type: Number, default: 1, min: 1 },
  },
  { timestamps: true },
);
attendanceSchema.index(
  { studentId: 1, date: 1, classId: 1 },
  { unique: true, partialFilterExpression: { kind: "daily" } },
);
attendanceSchema.index(
  { studentId: 1, sessionId: 1 },
  { unique: true, partialFilterExpression: { kind: "session" } },
);
attendanceSchema.index({ classId: 1, date: 1, kind: 1 });
export const Attendance = mongoose.model(
  "Attendance",
  attendanceSchema,
  "attendance",
);

/** School holidays. Attendance can't be taken on them and they never count. */
export const Holiday = mongoose.model(
  "Holiday",
  new Schema({
    date: { ...dateKey, unique: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
  }),
  "holidays",
);
