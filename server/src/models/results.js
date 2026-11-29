import mongoose from "mongoose";
import { subjects } from "./school.js";

const { Schema } = mongoose;
const reference = (ref) => ({
  type: Schema.Types.ObjectId,
  ref,
  required: true,
});

// Demo categories; labels only, no weighting is attached to them.
export const assessmentCategories = Object.freeze({
  class_test: "Class test",
  unit_test: "Unit test",
  term_exam: "Term exam",
  assignment: "Assignment",
  project: "Project",
  practical: "Practical",
});

const entry = new Schema(
  {
    studentId: reference("Student"),
    score: { type: Number, default: null, min: 0 },
    absent: { type: Boolean, default: false },
  },
  { _id: false },
);

// What students and parents see. Frozen at publish time; later draft edits
// don't change it until the teacher publishes again.
const snapshot = new Schema(
  {
    version: { type: Number, required: true, min: 1 },
    at: { type: Date, required: true },
    category: { type: String, required: true },
    name: { type: String, required: true },
    date: { type: String, required: true },
    maxMarks: { type: Number, required: true },
    passMarks: { type: Number, required: true },
    marks: [entry],
  },
  { _id: false },
);

const assessmentSchema = new Schema(
  {
    classId: reference("SchoolClass"),
    subjectCode: { type: String, required: true, enum: Object.keys(subjects) },
    teacherUserId: reference("User"),
    category: {
      type: String,
      required: true,
      enum: Object.keys(assessmentCategories),
    },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    maxMarks: { type: Number, required: true, min: 1, max: 1000 },
    passMarks: { type: Number, required: true, min: 0 },
    // Draft working copy version (metadata and marks sheet together).
    version: { type: Number, default: 1, min: 1 },
    published: { type: snapshot, default: undefined },
    // True when the draft differs from the published snapshot.
    unpublishedChanges: { type: Boolean, default: true },
  },
  { timestamps: true },
);
assessmentSchema.index({ classId: 1, subjectCode: 1, date: -1 });
assessmentSchema.index({ classId: 1, "published.version": 1 });
export const Assessment = mongoose.model(
  "Assessment",
  assessmentSchema,
  "assessments",
);

// Draft marks: one row per student per assessment. No row = not entered.
const markSchema = new Schema(
  {
    assessmentId: reference("Assessment"),
    studentId: reference("Student"),
    score: { type: Number, default: null, min: 0 },
    absent: { type: Boolean, default: false },
  },
  { timestamps: true },
);
markSchema.index({ assessmentId: 1, studentId: 1 }, { unique: true });
export const Mark = mongoose.model("Mark", markSchema, "marks");
