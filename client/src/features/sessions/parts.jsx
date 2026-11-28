import { Chip } from "@mui/material";
import { classLabel } from "../../components/ChildSwitcher.jsx";
import { formatDay } from "../../utils/schoolDates.js";

const statuses = {
  scheduled: { label: "Scheduled", color: "primary" },
  ongoing: { label: "In progress", color: "success" },
  completed: { label: "Completed", color: "default" },
  cancelled: { label: "Cancelled", color: "error" },
};

export function SessionStatus({ status }) {
  const s = statuses[status] || statuses.scheduled;
  return (
    // Colour marks the border only; the label keeps body-text contrast in both themes.
    <Chip
      size="small"
      variant="outlined"
      label={s.label}
      color={s.color}
      sx={{ color: "text.primary", fontWeight: 600 }}
    />
  );
}

export const timeRange = (s) => s.startTime + "–" + s.endTime;

export const shortDay = (key) =>
  formatDay(key, { weekday: "short", day: "numeric", month: "short" });

/** A tappable session summary. Status is always written out, not colour alone. */
// The visible text is the accessible name, so speech and voice control match.
// Without onOpen (e.g. on the dashboard) the card is not interactive.
export function SessionCard({ session, onOpen, showDate = false, showClass }) {
  const Tag = onOpen ? "button" : "div";
  return (
    <Tag
      {...(onOpen ? { type: "button", onClick: () => onOpen(session) } : {})}
      className={
        "session-card" +
        (onOpen ? " is-action" : "") +
        (session.status === "cancelled" ? " is-cancelled" : "")
      }
    >
      <span className="session-time">
        {showDate && <span>{shortDay(session.date)}</span>}
        <strong>{timeRange(session)}</strong>
      </span>
      <span className="session-main">
        <strong>
          <span className="subject-code" aria-hidden="true">
            {session.subjectCode}
          </span>
          <span className="subject-name">{session.subjectName}</span>
        </strong>
        <span>{session.topic}</span>
        {showClass && <span>{classLabel(session.schoolClass)}</span>}
      </span>
      <SessionStatus status={session.status} />
    </Tag>
  );
}
