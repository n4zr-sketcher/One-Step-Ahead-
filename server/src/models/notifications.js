import mongoose from "mongoose";

const { Schema } = mongoose;

// Optional email topics a student or parent can turn off. Security email
// (password reset) is not in this list and is always sent.
export const emailCategories = Object.freeze({
  sessions: "Classes and sessions",
  homework: "Homework",
  attendance: "Attendance",
  results: "Examination results",
  messages: "Teacher messages",
});

/**
 * One email to one recipient. `key` is the idempotency key, so the same event
 * never emails the same person twice. "accepted" means Gmail's SMTP server took
 * the message; it does not prove the message reached the inbox, so no
 * "delivered" state exists.
 */
const deliverySchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    category: {
      type: String,
      required: true,
      enum: [...Object.keys(emailCategories), "security"],
    },
    event: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    to: { type: String, required: true },
    subject: { type: String, required: true },
    // Rendered once when queued. Security email never stores its body (it
    // carries a reset link).
    text: String,
    html: String,
    status: {
      type: String,
      enum: [
        "pending",
        "processing",
        "retrying",
        "accepted",
        "failed",
        "skipped",
      ],
      default: "pending",
    },
    // Why it was skipped or failed (a short code, never the SMTP password).
    reason: String,
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    leaseUntil: Date,
    messageId: String,
    response: String,
    acceptedAt: Date,
    sourceJobId: Schema.Types.ObjectId,
    log: [
      new Schema(
        {
          at: { type: Date, default: Date.now },
          status: String,
          code: String,
        },
        { _id: false },
      ),
    ],
    // Delivery logs are kept for 180 days.
    expireAt: {
      type: Date,
      default: () => new Date(Date.now() + 180 * 86400000),
      expires: 0,
    },
  },
  { timestamps: true },
);
deliverySchema.index({ status: 1, nextAttemptAt: 1 });
deliverySchema.index({ userId: 1, createdAt: -1 });
export const EmailDelivery = mongoose.model(
  "EmailDelivery",
  deliverySchema,
  "emailDeliveries",
);

// One row per SMTP attempt, for the rolling 24-hour application limit.
export const EmailQuota = mongoose.model(
  "EmailQuota",
  new Schema({
    at: { type: Date, required: true, index: true, expires: 25 * 3600 },
    kind: { type: String, enum: ["notification", "security", "test"] },
    deliveryId: Schema.Types.ObjectId,
  }),
  "emailQuota",
);

// Sender-wide pause after Gmail rate limits or rejected credentials.
export const MailerState = mongoose.model(
  "MailerState",
  new Schema(
    {
      _id: String,
      pausedUntil: Date,
      reason: String,
      lastVerifiedAt: Date,
      lastVerifyResult: String,
    },
    { timestamps: true },
  ),
  "mailerState",
);
