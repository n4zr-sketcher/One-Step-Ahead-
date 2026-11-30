import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  Alert,
  Button,
  IconButton,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  UserRoundSearch,
} from "lucide-react";
import { fetchDashboard, fetchSessions } from "../app/store.js";
import { EmptyState } from "../components/Controls.jsx";
import {
  ChildSwitcher,
  useSelectedChild,
} from "../components/ChildSwitcher.jsx";
import {
  addDays,
  addMonths,
  daysFrom,
  formatDay,
  keyDate,
  longDay,
  monthEnd,
  monthStart,
  todayKey,
  weekStart,
} from "../utils/schoolDates.js";
import { SessionCard, shortDay, timeRange } from "./sessions/parts.jsx";
import { SessionForm } from "./sessions/SessionForm.jsx";
import { SessionDetail } from "./sessions/SessionDetail.jsx";
import { LoadingBlock } from "../components/Loading.jsx";

const views = [
  { id: "day", label: "Day", unit: "day" },
  { id: "week", label: "Week", unit: "week" },
  { id: "month", label: "Month", unit: "month" },
  { id: "list", label: "List", unit: "4 weeks" },
];

export function rangeFor(view, cursor) {
  if (view === "day") return { from: cursor, to: cursor };
  if (view === "week") {
    const from = weekStart(cursor);
    return { from, to: addDays(from, 6) };
  }
  if (view === "month")
    return { from: monthStart(cursor), to: monthEnd(cursor) };
  return { from: cursor, to: addDays(cursor, 27) };
}

function shift(view, cursor, direction) {
  if (view === "day") return addDays(cursor, direction);
  if (view === "week") return addDays(cursor, 7 * direction);
  if (view === "month") return addMonths(cursor, direction);
  return addDays(cursor, 28 * direction);
}

function heading(view, { from, to }) {
  if (view === "day") return longDay(from);
  if (view === "month")
    return formatDay(from, { month: "long", year: "numeric" });
  return shortDay(from) + " – " + shortDay(to);
}

function byDate(items) {
  const map = new Map();
  for (const s of items) map.set(s.date, [...(map.get(s.date) || []), s]);
  return map;
}

function DayList({ list, onOpen, showClass, empty = "No classes." }) {
  if (!list?.length) return <p className="muted-line">{empty}</p>;
  return (
    <div className="session-stack">
      {list.map((s) => (
        <SessionCard
          key={s.id}
          session={s}
          onOpen={onOpen}
          showClass={showClass}
        />
      ))}
    </div>
  );
}

function WeekView({ range, grouped, onOpen, showClass, today }) {
  return (
    <div className="week-view">
      {daysFrom(range.from, range.to).map((key) => (
        <section
          key={key}
          className={"week-day" + (key === today ? " is-today" : "")}
          aria-label={longDay(key)}
        >
          <h3>
            {formatDay(key, { weekday: "short" })}{" "}
            <span>{formatDay(key, { day: "numeric", month: "short" })}</span>
            {key === today && <span className="today-tag">Today</span>}
          </h3>
          <DayList
            list={grouped.get(key)}
            onOpen={onOpen}
            showClass={showClass}
          />
        </section>
      ))}
    </div>
  );
}

function MonthView({ range, grouped, onOpen, onPickDay, today }) {
  const lead = (keyDate(range.from).getUTCDay() + 6) % 7;
  const days = daysFrom(range.from, range.to);
  return (
    <div className="month-view">
      {/* Weekday labels are visual; each day below names itself for screen readers. */}
      <div className="month-row month-head" aria-hidden="true">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <ol className="month-grid" aria-label={heading("month", range)}>
        {Array.from({ length: lead }, (_, i) => (
          <li
            key={"lead" + i}
            className="month-cell is-blank"
            aria-hidden="true"
          />
        ))}
        {days.map((key) => {
          const list = grouped.get(key) || [];
          return (
            <li
              key={key}
              className={"month-cell" + (key === today ? " is-today" : "")}
              aria-current={key === today ? "date" : undefined}
            >
              <span className="month-date" aria-hidden="true">
                {keyDate(key).getUTCDate()}
              </span>
              <span className="visually-hidden">
                {longDay(key) +
                  ", " +
                  (list.length
                    ? list.length + (list.length === 1 ? " class" : " classes")
                    : "no classes")}
              </span>
              {list.slice(0, 3).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={
                    "month-chip" +
                    (s.status === "cancelled" ? " is-cancelled" : "")
                  }
                  onClick={() => onOpen(s)}
                >
                  <span>{s.startTime}</span> {s.subjectCode}
                  <span className="visually-hidden">
                    {", " +
                      s.subjectName +
                      ", " +
                      timeRange(s) +
                      (s.status === "cancelled" ? ", cancelled" : "")}
                  </span>
                </button>
              ))}
              {list.length > 3 && (
                <button
                  type="button"
                  className="month-more"
                  onClick={() => onPickDay(key)}
                >
                  +{list.length - 3} more
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ListView({ items, onOpen, showClass }) {
  const grouped = byDate(items);
  if (!items.length)
    return (
      <EmptyState icon={CalendarDays} title="No classes in these four weeks">
        Scheduled classes will appear here.
      </EmptyState>
    );
  return (
    <div className="list-view">
      {[...grouped.keys()].map((key) => (
        <section key={key} aria-label={longDay(key)}>
          <h3>{longDay(key)}</h3>
          <DayList
            list={grouped.get(key)}
            onOpen={onOpen}
            showClass={showClass}
          />
        </section>
      ))}
    </div>
  );
}

export function Sessions({ role, notify }) {
  const dispatch = useDispatch();
  const dash = useSelector((state) => state.dashboard);
  const { status, items } = useSelector((state) => state.sessions);
  const [view, setView] = useState("week");
  const [cursor, setCursor] = useState(todayKey);
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null);
  const today = todayKey();
  const data = dash.data?.role === role ? dash.data : null;
  const kids = role === "parent" ? data?.children || [] : [];
  const child = useSelectedChild(kids);
  const range = rangeFor(view, cursor);
  const studentId = role === "parent" ? child?.id : undefined;
  const ready = role !== "parent" || Boolean(child);

  useEffect(() => {
    if (dash.status === "idle") dispatch(fetchDashboard());
  }, [dispatch, dash.status]);

  const load = () =>
    dispatch(
      fetchSessions({
        from: range.from,
        to: range.to,
        ...(studentId ? { studentId } : {}),
      }),
    );
  useEffect(() => {
    if (ready) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, range.from, range.to, studentId, ready]);

  if (role === "parent" && data && !kids.length)
    return (
      <section className="panel">
        <EmptyState icon={UserRoundSearch} title="No linked child yet">
          Contact the school to verify the link to your child's account.
        </EmptyState>
      </section>
    );

  const isTeacher = role === "teacher";
  const grouped = byDate(items);
  const current = items.find((s) => s.id === openId) || null;
  const unit = views.find((v) => v.id === view).unit;
  const open = (s) => setOpenId(s.id);
  const props = { onOpen: open, showClass: isTeacher };

  return (
    <div className="sessions-page">
      {role === "parent" && <ChildSwitcher kids={kids} />}
      <section className="panel" aria-labelledby="sessions-range">
        <div className="sessions-toolbar">
          <ToggleButtonGroup
            exclusive
            size="small"
            value={view}
            onChange={(_, next) => next && setView(next)}
            aria-label="Calendar view"
          >
            {views.map((v) => (
              <ToggleButton key={v.id} value={v.id}>
                {v.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          {isTeacher && (
            <Button
              variant="contained"
              startIcon={<Plus size={18} aria-hidden="true" />}
              onClick={() => setForm({})}
              disabled={!data}
            >
              Schedule a class
            </Button>
          )}
        </div>
        <div className="section-line range-line">
          <h2 id="sessions-range" aria-live="polite">
            {heading(view, range)}
          </h2>
          <div className="calendar-controls">
            <IconButton
              aria-label={"Previous " + unit}
              onClick={() => setCursor(shift(view, cursor, -1))}
            >
              <ChevronLeft />
            </IconButton>
            <Button size="small" onClick={() => setCursor(today)}>
              Today
            </Button>
            <IconButton
              aria-label={"Next " + unit}
              onClick={() => setCursor(shift(view, cursor, 1))}
            >
              <ChevronRight />
            </IconButton>
          </div>
        </div>
        {status === "failed" ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" onClick={load}>
                Try again
              </Button>
            }
          >
            Classes could not be loaded. Check your connection and try again.
          </Alert>
        ) : status !== "ready" ? (
          <LoadingBlock label="Loading classes…" variant="list" rows={3} />
        ) : view === "day" ? (
          <DayList
            list={grouped.get(range.from)}
            empty="No classes on this day."
            {...props}
          />
        ) : view === "week" ? (
          <WeekView range={range} grouped={grouped} today={today} {...props} />
        ) : view === "month" ? (
          <MonthView
            range={range}
            grouped={grouped}
            today={today}
            onOpen={open}
            onPickDay={(key) => {
              setCursor(key);
              setView("day");
            }}
          />
        ) : (
          <ListView items={items} {...props} />
        )}
      </section>
      {current && !form && (
        <SessionDetail
          session={current}
          canManage={isTeacher}
          onClose={() => setOpenId(null)}
          onEdit={(s) => setForm({ session: s })}
          notify={notify}
        />
      )}
      {form && (
        <SessionForm
          open
          session={form.session}
          classes={data?.classes}
          onClose={() => setForm(null)}
          onSaved={(result) => {
            setForm(null);
            if (Array.isArray(result)) {
              setOpenId(null);
              setCursor(result[0].date);
              notify({
                message:
                  result.length === 1
                    ? "Class scheduled for " + longDay(result[0].date) + "."
                    : result.length + " weekly classes scheduled.",
              });
            } else notify({ message: "Class updated." });
          }}
        />
      )}
    </div>
  );
}
