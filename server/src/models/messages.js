import mongoose from "mongoose";
import { subjects } from "./school.js";

const { Schema } = mongoose;

export const audiences = ["everyone", "students", "parents"];

// A teacher's message to one of their classes. Important messages are also
// emailed (subject to each family's preferences).
const announcementSchema = new Schema(
  {
    classId: {
      type: Schema.Types.ObjectId,
      ref: "SchoolClass",
      required: true,
    },
    subjectCode: { type: String, required: true, enum: Object.keys(subjects) },
    teacherUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    audience: { type: String, enum: audiences, default: "everyone" },
    important: { type: Boolean, default: false },
    version: { type: Number, default: 1, min: 1 },
  },
  { timestamps: true },
);
announcementSchema.index({ classId: 1, createdAt: -1 });
announcementSchema.index({ teacherUserId: 1, createdAt: -1 });
export const Announcement = mongoose.model(
  "Announcement",
  announcementSchema,
  "announcements",
);
