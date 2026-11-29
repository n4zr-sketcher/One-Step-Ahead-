/**
 * Results arithmetic (policy comes from configuration, not hard-coded):
 *
 *   assessment % = score ÷ maximum × 100
 *   subject or overall % = Σ earned ÷ Σ maximum × 100 (weighted by maximum marks)
 *   counted rows: scored rows, plus absent rows when RESULT_ABSENT_POLICY=zero
 *                 (they add 0 earned and their maximum); "not entered" never counts
 *   passed (subject/overall) = % ≥ RESULT_PASS_PERCENT
 *   passed (assessment) = score ≥ that assessment's pass marks
 *   grade = first band in GRADE_SCALE whose minimum ≤ %
 *
 * Percentages are rounded to one decimal for display only; sums use raw marks.
 */
export function resultPolicy(config) {
  return {
    gradeScale: config.GRADE_SCALE,
    passPercent: config.RESULT_PASS_PERCENT,
    absent: config.RESULT_ABSENT_POLICY,
  };
}

export const round1 = (n) => Math.round(n * 10) / 10;

export function gradeFor(percentage, scale) {
  if (percentage === null) return null;
  return (scale.find((b) => percentage >= b.min) ?? scale.at(-1)).label;
}

/** One assessment for one student. */
export function assessmentResult(row, policy) {
  const status =
    row.score !== null && row.score !== undefined
      ? "scored"
      : row.absent
        ? "absent"
        : "not_entered";
  const percentage =
    status === "scored" ? round1((row.score / row.maxMarks) * 100) : null;
  return {
    status,
    score: status === "scored" ? row.score : null,
    percentage,
    grade: gradeFor(percentage, policy.gradeScale),
    passed: status === "scored" ? row.score >= row.passMarks : null,
  };
}

/** Weighted total over many assessments (rows: {score, absent, maxMarks}). */
export function weightedTotal(rows, policy) {
  let earned = 0;
  let maximum = 0;
  let counted = 0;
  for (const r of rows) {
    const scored = r.score !== null && r.score !== undefined;
    if (scored) {
      earned += r.score;
      maximum += r.maxMarks;
      counted += 1;
    } else if (r.absent && policy.absent === "zero") {
      maximum += r.maxMarks;
      counted += 1;
    }
  }
  const percentage = maximum ? round1((earned / maximum) * 100) : null;
  return {
    earned: Math.round(earned * 100) / 100,
    maximum,
    counted,
    percentage,
    grade: gradeFor(percentage, policy.gradeScale),
    passed: percentage === null ? null : percentage >= policy.passPercent,
  };
}
