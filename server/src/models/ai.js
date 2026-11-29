import mongoose from "mongoose";

const { Schema } = mongoose;

// Assistant requests per person per school day (no prompts or answers kept).
const usageSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  count: { type: Number, default: 0 },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 3 * 86400000),
    expires: 0,
  },
});
usageSchema.index({ userId: 1, day: 1 }, { unique: true });
export const AiUsage = mongoose.model("AiUsage", usageSchema, "aiUsage");
