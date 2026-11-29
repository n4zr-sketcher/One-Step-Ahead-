import mongoose from "mongoose";

const { Schema } = mongoose;
const userRef = { type: Schema.Types.ObjectId, ref: "User", required: true };

/**
 * A student's or parent's link to their own Google account (not school
 * login). Tokens are AES-256-GCM encrypted and never returned by the API.
 */
export const GoogleConnection = mongoose.model(
  "GoogleConnection",
  new Schema(
    {
      userId: { ...userRef, unique: true },
      googleEmail: String,
      scopes: [String],
      calendar: { type: Boolean, default: false },
      tasks: { type: Boolean, default: false },
      refreshToken: { type: String, required: true, select: false },
      accessToken: { type: String, select: false },
      accessExpiresAt: Date,
      calendarId: String,
      taskListId: String,
      // connected | reconnect_required
      status: { type: String, default: "connected" },
      lastError: String,
      lastSyncAt: Date,
      // Cursor for Google Tasks polling.
      tasksPolledAt: Date,
      connectedAt: { type: Date, default: Date.now },
    },
    { timestamps: true },
  ),
  "googleConnections",
);

/** One-time OAuth state, bound to the user, their sign-in session and a browser cookie. */
export const OAuthState = mongoose.model(
  "OAuthState",
  new Schema({
    stateHash: { type: String, required: true, unique: true },
    nonceHash: { type: String, required: true },
    userId: userRef,
    authSessionId: { type: Schema.Types.ObjectId, required: true },
    codeVerifier: { type: String, required: true }, // encrypted
    expiresAt: { type: Date, required: true, expires: 0 },
  }),
  "oauthStates",
);

/**
 * One Google object per user per school record: an event for a session, or a
 * task for a homework assignment. "pending" rows are (re)synced by the worker.
 */
const mappingSchema = new Schema(
  {
    userId: userRef,
    kind: { type: String, enum: ["event", "task"], required: true },
    entityId: { type: Schema.Types.ObjectId, required: true },
    remoteId: String,
    status: {
      type: String,
      enum: ["pending", "synced", "failed", "removed", "remote_deleted"],
      default: "pending",
    },
    // Hash of what was last written, so unchanged records cost no API call.
    syncedHash: String,
    // Task status last written to or read from Google.
    remoteStatus: String,
    remoteUpdatedAt: Date,
    // A create whose result is unknown; look for it before creating again.
    uncertain: { type: Boolean, default: false },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    leaseUntil: Date,
    lastError: String,
    syncedAt: Date,
  },
  { timestamps: true },
);
mappingSchema.index({ userId: 1, kind: 1, entityId: 1 }, { unique: true });
mappingSchema.index({ status: 1, nextAttemptAt: 1 });
mappingSchema.index({ userId: 1, remoteId: 1 });
export const ExternalMapping = mongoose.model(
  "ExternalMapping",
  mappingSchema,
  "externalMappings",
);
