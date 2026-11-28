import mongoose from "mongoose";
import { subjects } from "./school.js";

const { Schema } = mongoose;
const reference = (ref) => ({
  type: Schema.Types.ObjectId,
  ref,
  required: true,
});
const dateKey = { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ };
const clock = {
  type: String,
  required: true,
  match: /^([01]\d|2[0-3]):[0-5]\d$/,
};

const sessionSchema = new Schema(
  {
    classId: reference("SchoolClass"),
    subjectCode: {
      type: String,
      required: true,
      enum: Object.keys(subjects),
    },
    teacherUserId: reference("User"),
    topic: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: "", trim: true, maxlength: 1000 },
    date: dateKey,
    startTime: clock,
    endTime: clock,
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    // Only scheduled/cancelled are stored; ongoing/completed come from the clock.
    status: {
      type: String,
      enum: ["scheduled", "cancelled"],
      default: "scheduled",
    },
    cancelledAt: Date,
    cancelReason: { type: String, trim: true, maxlength: 300 },
    recurrenceId: Schema.Types.ObjectId,
    version: { type: Number, default: 1, min: 1 },
  },
  { timestamps: true },
);
sessionSchema.index({ classId: 1, startsAt: 1 });
sessionSchema.index({ teacherUserId: 1, startsAt: 1 });
sessionSchema.index({ classId: 1, date: 1 });
sessionSchema.index({ recurrenceId: 1 }, { sparse: true });
export const ClassSession = mongoose.model(
  "ClassSession",
  sessionSchema,
  "sessions",
);

/**
 * One document per class or teacher timetable. Transactions bump the lock so
 * concurrent schedule changes on the same timetable conflict and retry.
 */
export const ScheduleLock = mongoose.model(
  "ScheduleLock",
  new Schema({ _id: String, n: { type: Number, default: 0 } }),
  "scheduleLocks",
);
