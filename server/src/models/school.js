import mongoose from "mongoose";

export const subjects = Object.freeze({
  MAT: "Mathematics",
  SCI: "Science",
  SST: "Social Science",
  ENG: "English",
  TAM: "Tamil",
});
export const roles = ["teacher", "student", "parent"];
// Admins manage accounts only; they never see school records.
export const accountRoles = [...roles, "admin"];
const { Schema } = mongoose;
const requiredText = { type: String, required: true, trim: true };
const subjectCode = {
  type: String,
  required: true,
  enum: Object.keys(subjects),
};
const reference = (ref) => ({
  type: Schema.Types.ObjectId,
  ref,
  required: true,
});
const userRef = { ...reference("User"), unique: true };
const assignment = new Schema(
  { classId: reference("SchoolClass"), subjectCode },
  { _id: false },
);

export const User = mongoose.model(
  "User",
  new Schema({
    email: { ...requiredText, unique: true, lowercase: true },
    name: requiredText,
    active: { type: Boolean, default: true },
    // Master switch for optional email; emailPreferences picks topics.
    emailUpdates: { type: Boolean, default: true },
    emailPreferences: {
      sessions: { type: Boolean, default: true },
      homework: { type: Boolean, default: true },
      attendance: { type: Boolean, default: true },
      results: { type: Boolean, default: true },
      messages: { type: Boolean, default: true },
    },
    inAppUpdates: { type: Boolean, default: true },
    lastLoginAt: Date,
    role: { type: String, required: true, enum: accountRoles },
    passwordHash: { type: String, required: true, select: false },
  }),
  "users",
);
export const Subject = mongoose.model(
  "Subject",
  new Schema({
    code: { ...subjectCode, unique: true },
    name: { ...requiredText, enum: Object.values(subjects) },
  }),
  "subjects",
);
const classSchema = new Schema({
  academicYear: requiredText,
  grade: requiredText,
  section: requiredText,
});
classSchema.index({ academicYear: 1, grade: 1, section: 1 }, { unique: true });
export const SchoolClass = mongoose.model(
  "SchoolClass",
  classSchema,
  "classes",
);
export const Student = mongoose.model(
  "Student",
  new Schema({
    userId: userRef,
    classId: reference("SchoolClass"),
  }),
  "students",
);
export const Teacher = mongoose.model(
  "Teacher",
  new Schema({
    userId: userRef,
    assignments: [assignment],
  }),
  "teachers",
);
export const Parent = mongoose.model(
  "Parent",
  new Schema({
    userId: userRef,
    linkedStudentIds: [reference("Student")],
  }),
  "parents",
);
export const schoolModels = [
  User,
  Subject,
  SchoolClass,
  Student,
  Teacher,
  Parent,
];
