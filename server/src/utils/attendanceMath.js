/**
 * Attendance percentage.
 *
 *   attended = present (+ late when late counts as present)
 *   counted  = present + late + absent (+ leave when leave counts as absent)
 *   percent  = attended / counted × 100, rounded to one decimal; null if counted is 0
 *
 * Only marked, non-holiday days are passed in, so unmarked days and holidays
 * never affect the result.
 */
export function policyFrom(config) {
  return {
    lateCountsAsPresent: config.ATTENDANCE_LATE_COUNTS_PRESENT,
    leave: config.ATTENDANCE_LEAVE_POLICY,
    lowThreshold: config.ATTENDANCE_LOW_THRESHOLD,
    lowMinDays: config.ATTENDANCE_LOW_MIN_DAYS,
  };
}

export function tally(statuses, policy) {
  const counts = { present: 0, late: 0, absent: 0, leave: 0 };
  for (const s of statuses) if (s in counts) counts[s] += 1;
  const attended =
    counts.present + (policy.lateCountsAsPresent ? counts.late : 0);
  const counted =
    counts.present +
    counts.late +
    counts.absent +
    (policy.leave === "absent" ? counts.leave : 0);
  return {
    ...counts,
    marked: counts.present + counts.late + counts.absent + counts.leave,
    attended,
    counted,
    percentage: counted ? Math.round((attended / counted) * 1000) / 10 : null,
  };
}

/** Below the threshold, and only once there are enough counted days to judge. */
export const isLow = (t, policy) =>
  t.percentage !== null &&
  t.counted >= policy.lowMinDays &&
  t.percentage < policy.lowThreshold;
