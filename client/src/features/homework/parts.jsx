import { Chip } from "@mui/material";
import { classLabel } from "../../components/ChildSwitcher.jsx";
import { formatDay } from "../../utils/schoolDates.js";

const statuses = {
  pending: { label: "To do", color: "primary" },
  overdue: { label: "Overdue", color: "error" },
  completed: { label: "Done", color: "success" },
};

/** Colour marks the border only; the written label carries the meaning. */
export function ProgressStatus({ status }) {
  const s = statuses[status] ?? statuses.pending;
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

export const dueText = (hw) =>
  "Due " +
  formatDay(hw.dueDate, { weekday: "short", day: "numeric", month: "short" }) +
  (hw.dueTime ? ", " + hw.dueTime : "");

export function countsText(c) {
  const parts = [c.completed + " of " + c.students + " done"];
  if (c.overdue) parts.push(c.overdue + " overdue");
  return parts.join(" · ");
}

export const problemText = {
  due_in_past:
    "That due date and time have already passed. Choose a later time.",
  invalid_session:
    "That class can't be linked. Choose a scheduled class for the same class and subject.",
  invalid_time: "That time doesn't exist on this date. Choose another time.",
  version_conflict:
    "This homework was changed somewhere else. Close this window and try again.",
  homework_removed: "This homework has been removed.",
  progress_conflict:
    "This was updated in another window. Refresh the page and try again.",
  not_found: "You can only set homework for your own classes and subjects.",
  network_error:
    "You appear to be offline. Check your connection and try again.",
};
export const problemFor = (error) => {
  const code =
    error?.response?.data?.error ?? (error?.response ? "" : "network_error");
  return (
    problemText[code] ?? "That didn't work. Check the details and try again."
  );
};

/** Summary of one homework item; a button when it can be opened. */
export function HomeworkCard({ hw, onOpen, showClass, extra, children }) {
  const Tag = onOpen ? "button" : "div";
  const status = hw.progress?.status;
  return (
    <div className={"homework-item" + (status ? " is-" + status : "")}>
      <Tag
        {...(onOpen ? { type: "button", onClick: () => onOpen(hw) } : {})}
        className={"session-card" + (onOpen ? " is-action" : "")}
      >
        <span className="session-main">
          <strong>
            <span className="subject-code" aria-hidden="true">
              {hw.subjectCode}
            </span>
            <span className="subject-name">{hw.title}</span>
          </strong>
          <span>
            {hw.subjectName}
            {showClass && " · " + classLabel(hw.schoolClass)}
          </span>
          <span>
            {dueText(hw)}
            {extra && " · " + extra}
          </span>
        </span>
        {status && <ProgressStatus status={status} />}
      </Tag>
      {children}
    </div>
  );
}
