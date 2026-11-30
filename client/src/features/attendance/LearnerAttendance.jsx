import { useCallback, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Alert, Button } from "@mui/material";
import { ClipboardCheck, UserRoundSearch } from "lucide-react";
import { fetchDashboard } from "../../app/store.js";
import { EmptyState } from "../../components/Controls.jsx";
import {
  ChildSwitcher,
  useSelectedChild,
} from "../../components/ChildSwitcher.jsx";
import { api } from "../../services/api.js";
import {
  daysFrom,
  formatDay,
  keyDate,
  longDay,
} from "../../utils/schoolDates.js";
import {
  PeriodPicker,
  Stat,
  currentPeriod,
  formulaText,
  percentText,
  periodLabel,
  periodRange,
  statusLabel,
  tally,
} from "./parts.jsx";
import { LoadingBlock } from "../../components/Loading.jsx";

function MonthCalendar({ range, days, holidays }) {
  const marks = new Map(days.map((d) => [d.date, d.status]));
  const off = new Map(holidays.map((h) => [h.date, h.name]));
  const lead = (keyDate(range.from).getUTCDay() + 6) % 7;
  return (
    <div className="month-view attendance-calendar">
      <div className="month-row month-head" aria-hidden="true">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <ol className="month-grid" aria-label="Daily attendance">
        {Array.from({ length: lead }, (_, i) => (
          <li
            key={"lead" + i}
            className="month-cell is-blank"
            aria-hidden="true"
          />
        ))}
        {daysFrom(range.from, range.to).map((key) => {
          const status = marks.get(key);
          const holiday = off.get(key);
          return (
            <li key={key} className="month-cell">
              <span className="month-date" aria-hidden="true">
                {keyDate(key).getUTCDate()}
              </span>
              <span className="visually-hidden">{longDay(key)}:</span>
              {holiday ? (
                <span className="day-mark mark-holiday">Holiday</span>
              ) : status ? (
                <span className={"day-mark mark-" + status}>
                  {statusLabel(status)}
                </span>
              ) : (
                <span className="visually-hidden">no mark</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function YearTable({ year, days, policy }) {
  const rows = Array.from({ length: 12 }, (_, m) => {
    const prefix = year + "-" + String(m + 1).padStart(2, "0");
    return {
      label: formatDay(prefix + "-01", { month: "long" }),
      ...tally(
        days.filter((d) => d.date.startsWith(prefix)).map((d) => d.status),
        policy,
      ),
    };
  }).filter((r) => r.marked);
  if (!rows.length) return null;
  return (
    <div className="table-wrap">
      <table className="data-table">
        <caption className="visually-hidden">Attendance by month</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Marked days</th>
            <th scope="col">Attendance</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td>{r.marked}</td>
              <td>{percentText(r.percentage)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SubjectTable({ sessions }) {
  if (!sessions.length) return null;
  return (
    <section aria-labelledby="subject-attendance">
      <h3 id="subject-attendance">Attendance in class sessions</h3>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Subject</th>
              <th scope="col">Present</th>
              <th scope="col">Late</th>
              <th scope="col">Absent</th>
              <th scope="col">Leave</th>
              <th scope="col">Attendance</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.code}>
                <th scope="row">{s.name}</th>
                <td>{s.present}</td>
                <td>{s.late}</td>
                <td>{s.absent}</td>
                <td>{s.leave}</td>
                <td>{percentText(s.percentage)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function LearnerAttendance({ role }) {
  const dispatch = useDispatch();
  const dash = useSelector((state) => state.dashboard);
  const data = dash.data?.role === role ? dash.data : null;
  const kids = role === "parent" ? data?.children || [] : [];
  const child = useSelectedChild(kids);
  const [period, setPeriod] = useState(currentPeriod);
  const [summary, setSummary] = useState(null);
  const [failed, setFailed] = useState(false);
  const range = periodRange(period);
  const studentId = role === "parent" ? child?.id : undefined;
  const ready = role !== "parent" || Boolean(child);

  useEffect(() => {
    if (dash.status === "idle") dispatch(fetchDashboard());
  }, [dispatch, dash.status]);

  const load = useCallback(async () => {
    setFailed(false);
    setSummary(null);
    try {
      const { data: body } = await api.get("/attendance/summary", {
        params: { ...range, ...(studentId ? { studentId } : {}) },
      });
      setSummary(body.summary);
    } catch {
      setFailed(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.from, range.to, studentId]);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  if (role === "parent" && data && !kids.length)
    return (
      <section className="panel">
        <EmptyState icon={UserRoundSearch} title="No linked child yet">
          Contact the school to verify the link to your child's account.
        </EmptyState>
      </section>
    );

  const who = role === "parent" && child ? child.name + "'s" : "Your";
  return (
    <div className="sessions-page">
      {role === "parent" && <ChildSwitcher kids={kids} />}
      <section className="panel" aria-labelledby="attendance-period">
        <PeriodPicker value={period} onChange={setPeriod} />
        <h2
          id="attendance-period"
          className="period-heading"
          aria-live="polite"
        >
          {who} attendance, {periodLabel(period)}
        </h2>
        {failed ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" onClick={load}>
                Try again
              </Button>
            }
          >
            Attendance could not be loaded. Check your connection and try again.
          </Alert>
        ) : !summary ? (
          <LoadingBlock label="Loading attendance…" variant="table" rows={4} />
        ) : !summary.student ? (
          <EmptyState icon={ClipboardCheck} title="No class enrollment found">
            Attendance will appear once the school confirms the enrollment.
          </EmptyState>
        ) : (
          <div className="attendance-body">
            <div className="stat-row stat-row-5">
              <Stat
                label="Attendance"
                value={percentText(summary.daily.percentage)}
              />
              <Stat label="Present" value={summary.daily.present} />
              <Stat label="Late" value={summary.daily.late} />
              <Stat label="Absent" value={summary.daily.absent} />
              <Stat label="Leave" value={summary.daily.leave} />
            </div>
            {summary.daily.low && (
              <Alert severity="warning">
                Attendance is below {summary.policy.lowThreshold}% for this
                period.
              </Alert>
            )}
            {!summary.days.length && (
              <p className="muted-line">
                No attendance has been marked in this period yet.
              </p>
            )}
            <p className="muted-line">{formulaText(summary.policy)}</p>
            {period.month === "all" ? (
              <YearTable
                year={period.year}
                days={summary.days}
                policy={summary.policy}
              />
            ) : (
              <MonthCalendar
                range={range}
                days={summary.days}
                holidays={summary.holidays}
              />
            )}
            <SubjectTable sessions={summary.sessions} />
          </div>
        )}
      </section>
    </div>
  );
}
