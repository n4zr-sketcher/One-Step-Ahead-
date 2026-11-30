import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  Alert,
  Button,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";
import { School } from "lucide-react";
import { fetchDashboard } from "../app/store.js";
import { ChoiceField, EmptyState } from "../components/Controls.jsx";
import { classLabel } from "../components/ChildSwitcher.jsx";
import { api } from "../services/api.js";
import { todayKey } from "../utils/schoolDates.js";
import { Register } from "./attendance/Register.jsx";
import { LearnerAttendance } from "./attendance/LearnerAttendance.jsx";
import {
  PeriodPicker,
  currentPeriod,
  formulaText,
  percentText,
  periodLabel,
  periodRange,
} from "./attendance/parts.jsx";
import { timeRange } from "./sessions/parts.jsx";
import { LoadingBlock } from "../components/Loading.jsx";

function DateField({ value, onChange }) {
  return (
    <TextField
      label="Date"
      type="date"
      value={value}
      onChange={(e) => e.target.value && onChange(e.target.value)}
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput: { max: todayKey() },
      }}
      size="small"
      fullWidth
    />
  );
}

function ClassField({ classes, value, onChange }) {
  return (
    <ChoiceField
      label="Class"
      value={value}
      onChange={onChange}
      options={classes.map((c) => ({ value: c.id, label: classLabel(c) }))}
      fullWidth
    />
  );
}

function SessionRegister({ notify }) {
  const [date, setDate] = useState(todayKey);
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState("");
  useEffect(() => {
    let live = true;
    setList(null);
    setFailed(false);
    api
      .get("/sessions", { params: { from: date, to: date } })
      .then(({ data }) => {
        if (!live) return;
        const open = data.sessions.filter((s) => s.status !== "cancelled");
        setList(open);
        setChosen(open[0]?.id ?? "");
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [date]);
  return (
    <>
      <div className="form-pair">
        <DateField value={date} onChange={setDate} />
        {list?.length ? (
          <ChoiceField
            label="Class session"
            value={chosen}
            onChange={setChosen}
            options={list.map((s) => ({
              value: s.id,
              label:
                timeRange(s) +
                " " +
                s.subjectName +
                " — " +
                classLabel(s.schoolClass),
            }))}
            fullWidth
          />
        ) : null}
      </div>
      {failed ? (
        <Alert severity="error">
          Classes for this day could not be loaded. Try another date.
        </Alert>
      ) : !list ? (
        <LoadingBlock label="Loading classes…" variant="list" rows={3} />
      ) : !list.length ? (
        <p className="muted-line">
          You have no classes on this day. Choose another date, or use the daily
          register.
        </p>
      ) : (
        chosen && <Register query={{ sessionId: chosen }} notify={notify} />
      )}
    </>
  );
}

function ClassSummary({ classes }) {
  const [classId, setClassId] = useState(classes[0].id);
  const [period, setPeriod] = useState(currentPeriod);
  const [summary, setSummary] = useState(null);
  const [failed, setFailed] = useState(false);
  const range = periodRange(period);
  const load = () => {
    setSummary(null);
    setFailed(false);
    api
      .get("/attendance/class-summary", { params: { classId, ...range } })
      .then(({ data }) => setSummary(data.summary))
      .catch(() => setFailed(true));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [classId, range.from, range.to]);
  return (
    <>
      <div className="summary-filters">
        <ClassField classes={classes} value={classId} onChange={setClassId} />
        <PeriodPicker value={period} onChange={setPeriod} />
      </div>
      {failed ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" onClick={load}>
              Try again
            </Button>
          }
        >
          The summary could not be loaded.
        </Alert>
      ) : !summary ? (
        <LoadingBlock label="Loading summary…" variant="table" rows={4} />
      ) : (
        <>
          <p className="muted-line">
            {periodLabel(period)}: {summary.markedDays}{" "}
            {summary.markedDays === 1 ? "day" : "days"} marked.{" "}
            {formulaText(summary.policy)}
          </p>
          <div className="table-wrap">
            <table className="data-table">
              <caption className="visually-hidden">
                Daily attendance by student
              </caption>
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Present</th>
                  <th scope="col">Late</th>
                  <th scope="col">Absent</th>
                  <th scope="col">Leave</th>
                  <th scope="col">Attendance</th>
                </tr>
              </thead>
              <tbody>
                {summary.students.map((s) => (
                  <tr key={s.id}>
                    <th scope="row">{s.name}</th>
                    <td>{s.present}</td>
                    <td>{s.late}</td>
                    <td>{s.absent}</td>
                    <td>{s.leave}</td>
                    <td>
                      {s.percentage === null
                        ? "No marks"
                        : percentText(s.percentage)}
                      {s.low && (
                        <span className="low-flag">
                          {" "}
                          Below {summary.policy.lowThreshold}%
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

function TeacherAttendance({ notify }) {
  const dispatch = useDispatch();
  const dash = useSelector((state) => state.dashboard);
  const [mode, setMode] = useState("daily");
  const [date, setDate] = useState(todayKey);
  const [classId, setClassId] = useState("");
  useEffect(() => {
    if (dash.status === "idle") dispatch(fetchDashboard());
  }, [dispatch, dash.status]);
  const classes = dash.data?.role === "teacher" ? dash.data.classes : null;
  if (!classes)
    return (
      <LoadingBlock
        label="Loading your classes…"
        variant="cards"
        rows={3}
        panel
      />
    );
  if (!classes.length)
    return (
      <section className="panel">
        <EmptyState icon={School} title="No classes assigned yet">
          You can take attendance once the school assigns you a class.
        </EmptyState>
      </section>
    );
  const selected = classId || classes[0].id;
  return (
    <section className="panel attendance-panel" aria-label="Attendance">
      <ToggleButtonGroup
        exclusive
        size="small"
        value={mode}
        onChange={(_, next) => next && setMode(next)}
        aria-label="Attendance view"
      >
        <ToggleButton value="daily">Daily register</ToggleButton>
        <ToggleButton value="session">Class session</ToggleButton>
        <ToggleButton value="summary">Summary</ToggleButton>
      </ToggleButtonGroup>
      {mode === "daily" && (
        <>
          <div className="form-pair">
            <ClassField
              classes={classes}
              value={selected}
              onChange={setClassId}
            />
            <DateField value={date} onChange={setDate} />
          </div>
          <Register query={{ classId: selected, date }} notify={notify} />
        </>
      )}
      {mode === "session" && <SessionRegister notify={notify} />}
      {mode === "summary" && <ClassSummary classes={classes} />}
    </section>
  );
}

export function Attendance({ role, notify }) {
  return role === "teacher" ? (
    <TeacherAttendance notify={notify} />
  ) : (
    <LearnerAttendance role={role} />
  );
}
