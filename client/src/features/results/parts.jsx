import { Chip } from "@mui/material";

export const marksText = (a) =>
  a.status === "scored"
    ? a.score + " / " + a.maxMarks
    : a.status === "absent"
      ? "Absent"
      : "Not entered";

export const percentText = (p) =>
  p === null || p === undefined ? "—" : p + "%";

export const resultText = (passed) =>
  passed === true ? "Passed" : passed === false ? "Below pass mark" : "—";

/** Plain-language summary of the configured rules (no official policy implied). */
export function policyText(policy) {
  return (
    "Overall and subject results = total marks ÷ total maximum marks, so longer papers count for more. " +
    "Pass mark: " +
    policy.passPercent +
    "%. " +
    (policy.absent === "zero"
      ? "An absence counts as zero marks."
      : "Assessments marked Absent aren't counted.") +
    " Grades: " +
    policy.gradeScale.map((b) => b.label + " from " + b.min + "%").join(", ") +
    "."
  );
}

const states = {
  draft: { label: "Draft", color: "default" },
  published: { label: "Published", color: "success" },
  changed: { label: "Changes not published", color: "warning" },
};
export function PublishStatus({ assessment }) {
  const key =
    assessment.status === "draft"
      ? "draft"
      : assessment.unpublishedChanges
        ? "changed"
        : "published";
  const s = states[key];
  return (
    <Chip
      size="small"
      variant="outlined"
      label={s.label}
      color={s.color}
      sx={{ color: "text.primary", fontWeight: 600 }}
    />
  );
}

export const problemText = {
  marks_incomplete:
    "Enter a mark or tick Absent for every student before publishing.",
  score_out_of_range: "A mark is higher than the maximum marks.",
  invalid_pass_marks: "Pass marks can't be more than the maximum marks.",
  version_conflict:
    "This assessment was changed somewhere else. Reload it and try again.",
  nothing_to_publish: "There are no changes to publish.",
  already_published: "Published assessments can't be deleted.",
  unknown_student: "The class list has changed. Reload and try again.",
  not_found:
    "You can only manage assessments for your own classes and subjects.",
  network_error:
    "You appear to be offline. Check your connection and try again.",
};
export function problemFor(error) {
  const data = error?.response?.data;
  const code = data?.error ?? (error?.response ? "" : "network_error");
  const text =
    problemText[code] ?? "That didn't work. Check the details and try again.";
  return code === "marks_incomplete" && data.missing
    ? text + " " + data.missing + " still to enter."
    : text;
}
