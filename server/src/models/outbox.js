import mongoose from "mongoose";

const { Schema } = mongoose;

// Durable outbox. Jobs are written in the same transaction as the school record
// change; the Phase 09 worker delivers them (in-app, email, Google Calendar).
const outboxSchema = new Schema(
  {
    type: { type: String, required: true },
    operationKey: { type: String, required: true, unique: true },
    entityType: { type: String, required: true },
    entityId: { type: Schema.Types.ObjectId, required: true },
    entityVersion: { type: Number, required: true },
    payload: { type: Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ["pending", "processing", "done", "failed", "superseded"],
      default: "pending",
    },
    attempts: { type: Number, default: 0 },
    availableAt: { type: Date, default: Date.now },
    leaseUntil: Date,
    lastError: String,
  },
  { timestamps: true },
);
outboxSchema.index({ status: 1, availableAt: 1 });
outboxSchema.index({ entityType: 1, entityId: 1, entityVersion: 1 });
export const OutboxJob = mongoose.model(
  "OutboxJob",
  outboxSchema,
  "outboxJobs",
);
