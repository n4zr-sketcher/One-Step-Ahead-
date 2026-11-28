import mongoose from "mongoose";
const { Schema } = mongoose;
const userId = {
  type: Schema.Types.ObjectId,
  ref: "User",
  required: true,
  index: true,
};
const expiresAt = { type: Date, required: true, expires: 0 };
export const AuthSession = mongoose.model(
  "AuthSession",
  new Schema(
    {
      userId,
      expiresAt,
      refreshHash: { type: String, required: true, select: false },
      revokedAt: Date,
    },
    { timestamps: true },
  ),
  "authSessions",
);
export const PasswordReset = mongoose.model(
  "PasswordReset",
  new Schema({
    userId: { ...userId, unique: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt,
  }),
  "passwordResetTokens",
);
export const AuditLog = mongoose.model(
  "AuditLog",
  new Schema({
    userId,
    operation: { type: String, required: true },
    entityType: String,
    entityId: Schema.Types.ObjectId,
    fields: [String],
    // Before/after values for corrections, e.g. [{studentId, from, to}].
    changes: [Schema.Types.Mixed],
    reason: { type: String, maxlength: 300 },
    at: { type: Date, default: Date.now },
  }),
  "auditLogs",
);
