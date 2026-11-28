import { ChoiceField } from "../../components/Controls.jsx";
import { monthEnd, todayKey } from "../../utils/schoolDates.js";

export const statusOptions = [
  { value: "present", label: "Present", short: "P" },
  { value: "absent", label: "Absent", short: "A" },
  { value: "late", label: "Late", short: "L" },
  { value: "leave", label: "Leave", short: "LV" },
];
export const statusLabel = (value) =>
  statusOptions.find((s) => s.value === value)?.label ?? "Not marked";

export const percentText = (p) =>
  p === null || p === undefined ? "—" : p + "%";

/** Same arithmetic as the server (see docs/DECISIONS.md, Phase 06). */
export function tally(statuses, policy) {
  const c = { present: 0, late: 0, absent: 0, leave: 0 };
  for (const s of statuses) if (s in c) c[s] += 1;
  const attended = c.present + (policy.lateCountsAsPresent ? c.late : 0);
  const counted =
    c.present + c.late + c.absent + (policy.leave === "absent" ? c.leave : 0);
  return {
    ...c,
    marked: c.present + c.late + c.absent + c.leave,
    percentage: counted ? Math.round((attended / counted) * 1000) / 10 : null,
  };
}

/** One plain sentence explaining how the percentage is worked out. */
export function formulaText(policy) {
  const top = policy.lateCountsAsPresent ? "Present + Late" : "Present";
  const bottom =
    "Present + Late + Absent" + (policy.leave === "absent" ? " + Leave" : "");
  return (
    "Attendance = (" +
    top +
    ") ÷ (" +
    bottom +
    ")." +
    (policy.lateCountsAsPresent ? "" : " Late days don't count as attended.") +
    (policy.leave === "absent"
      ? " Leave counts as absent."
      : " Leave days aren't counted.") +
    " Holidays and days without a mark aren't counted."
  );
}

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Month or whole-year period → inclusive date range. */
export function periodRange({ year, month }) {
  if (month === "all") return { from: year + "-01-01", to: year + "-12-31" };
  const from = year + "-" + String(Number(month) + 1).padStart(2, "0") + "-01";
  return { from, to: monthEnd(from) };
}

export function currentPeriod() {
  const t = todayKey();
  return {
    year: Number(t.slice(0, 4)),
    month: String(Number(t.slice(5, 7)) - 1),
  };
}

export const periodLabel = ({ year, month }) =>
  month === "all" ? "All of " + year : months[Number(month)] + " " + year;

export function PeriodPicker({ value, onChange }) {
  const thisYear = currentPeriod().year;
  return (
    <div className="form-pair period-picker">
      <ChoiceField
        label="Month"
        value={value.month}
        onChange={(month) => onChange({ ...value, month })}
        options={[
          ...months.map((m, i) => ({ value: String(i), label: m })),
          { value: "all", label: "Whole year" },
        ]}
        fullWidth
      />
      <ChoiceField
        label="Year"
        value={String(value.year)}
        onChange={(year) => onChange({ ...value, year: Number(year) })}
        options={[thisYear - 1, thisYear].map((y) => ({
          value: String(y),
          label: String(y),
        }))}
        fullWidth
      />
    </div>
  );
}

export function Stat({ label, value }) {
  return (
    <div className="stat-tile">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

export const closedText = {
  holiday: "Attendance isn't taken on holidays.",
  future_date: "You can't take attendance for a future date.",
  session_not_started:
    "This class hasn't started yet. Take attendance once it begins.",
  session_cancelled:
    "This class was cancelled, so there's no attendance to take.",
};
