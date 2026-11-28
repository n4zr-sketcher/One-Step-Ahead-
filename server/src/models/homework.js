import mongoose from "mongoose";
import { subjects } from "./school.js";

const { Schema } = mongoose;
const reference = (ref) => ({
  type: Schema.Types.ObjectId,
  ref,
  required: true,
});

// The assignment set by the teacher. "removed" hides it from students but keeps
// the record and everyone's progress for the audit trail and Tasks clean-up.
const homeworkSchema = new Schema(
  {
    classId: reference("SchoolClass"),
    subjectCode: { type: String, required: true, enum: Object.keys(subjects) },
    teacherUserId: reference("User"),
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: "", trim: true, maxlength: 2000 },
    dueDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    dueTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    // UTC instant after which unfinished work is overdue: the due time, or the
    // end of the due date in the school timezone when no time is set.
    dueAt: { type: Date, required: true },
    sessionId: { type: Schema.Types.ObjectId, ref: "ClassSession" },
    status: { type: String, enum: ["active", "removed"], default: "active" },
    removedAt: Date,
    version: { type: Number, default: 1, min: 1 },
  },
  { timestamps: true },
);
homeworkSchema.index({ classId: 1, status: 1, dueAt: 1 });
homeworkSchema.index({ teacherUserId: 1, dueAt: -1 });
export const Homework = mongoose.model("Homework", homeworkSchema, "homeworks");

// One row per student per assignment. A student's change touches only their row.
const progressSchema = new Schema(
  {
    homeworkId: reference("Homework"),
    studentId: reference("Student"),
    status: {
      type: String,
      enum: ["pending", "completed"],
      default: "pending",
    },
    completedAt: Date,
    version: { type: Number, default: 1, min: 1 },
  },
  { timestamps: true },
);
progressSchema.index({ homeworkId: 1, studentId: 1 }, { unique: true });
progressSchema.index({ studentId: 1, status: 1 });
export const HomeworkProgress = mongoose.model(
  "HomeworkProgress",
  progressSchema,
  "homeworkProgress",
);
