import { AiUsage } from "../models/ai.js";

/** Count one request if the person is under today's limit; false when used up. */
export async function takeQuota(userId, day, limit) {
  try {
    const row = await AiUsage.findOneAndUpdate(
      { userId, day, count: { $lt: limit } },
      { $inc: { count: 1 } },
      { upsert: true, returnDocument: "after" },
    ).lean();
    return Boolean(row);
  } catch (error) {
    // The upsert collided with today's row at the limit: no quota left.
    if (error?.code === 11000) return false;
    throw error;
  }
}

/** Give a request back when the provider never answered. */
export function returnQuota(userId, day) {
  return AiUsage.updateOne(
    { userId, day, count: { $gt: 0 } },
    { $inc: { count: -1 } },
  );
}

export async function usedToday(userId, day) {
  return (
    (await AiUsage.findOne({ userId, day }).select("count").lean())?.count ?? 0
  );
}
