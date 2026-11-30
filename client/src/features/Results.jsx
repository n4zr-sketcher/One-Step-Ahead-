import { useCallback, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Alert, Button } from "@mui/material";
import { ChartNoAxesColumnIncreasing, Plus, School } from "lucide-react";
import { fetchDashboard } from "../app/store.js";
import { EmptyState } from "../components/Controls.jsx";
import { classLabel } from "../components/ChildSwitcher.jsx";
import { api } from "../services/api.js";
import { formatDay } from "../utils/schoolDates.js";
import { AssessmentForm } from "./results/AssessmentForm.jsx";
import { MarksSheet } from "./results/MarksSheet.jsx";
import { LearnerResults } from "./results/LearnerResults.jsx";
import { PublishStatus } from "./results/parts.jsx";
import { LoadingBlock } from "../components/Loading.jsx";

function TeacherResults({ notify }) {
  const dispatch = useDispatch();
  const dash = useSelector((state) => state.dashboard);
  const classes = dash.data?.role === "teacher" ? dash.data.classes : null;
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null);
  useEffect(() => {
    if (dash.status === "idle") dispatch(fetchDashboard());
  }, [dispatch, dash.status]);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const { data } = await api.get("/assessments");
      setItems(data.assessments);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (classes && !classes.length)
    return (
      <section className="panel">
        <EmptyState icon={School} title="No classes assigned yet">
          You can record marks once the school assigns you a class.
        </EmptyState>
      </section>
    );
  return (
    <section
      className="panel homework-panel"
      aria-labelledby="assessments-heading"
    >
      <div className="sessions-toolbar">
        <h2 id="assessments-heading">Assessments</h2>
        <Button
          variant="contained"
          startIcon={<Plus size={18} aria-hidden="true" />}
          onClick={() => setForm({})}
          disabled={!classes}
        >
          New assessment
        </Button>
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
          Assessments could not be loaded.
        </Alert>
      ) : !items ? (
        <LoadingBlock label="Loading assessments…" variant="list" rows={3} />
      ) : !items.length ? (
        <EmptyState
          icon={ChartNoAxesColumnIncreasing}
          title="No assessments yet"
        >
          Create an assessment, enter marks as a draft, then publish when ready.
        </EmptyState>
      ) : (
        <div className="session-stack">
          {items.map((a) => (
            <button
              key={a.id}
              type="button"
              className="session-card is-action"
              onClick={() => setOpenId(a.id)}
            >
              <span className="session-main">
                <strong>
                  <span className="subject-code" aria-hidden="true">
                    {a.subjectCode}
                  </span>
                  <span className="subject-name">{a.name}</span>
                </strong>
                <span>
                  {a.categoryLabel} · {classLabel(a.schoolClass)} ·{" "}
                  {formatDay(a.date, { day: "numeric", month: "short" })}
                </span>
                <span>
                  Out of {a.maxMarks} · {a.entered} of {a.students} entered
                </span>
              </span>
              <PublishStatus assessment={a} />
            </button>
          ))}
        </div>
      )}
      {openId && !form && (
        <MarksSheet
          id={openId}
          onClose={() => setOpenId(null)}
          onEdit={(assessment) => setForm({ assessment })}
          onChanged={load}
          notify={notify}
        />
      )}
      {form && (
        <AssessmentForm
          assessment={form.assessment}
          classes={classes}
          onClose={() => setForm(null)}
          onSaved={(saved, edited) => {
            setForm(null);
            setOpenId(saved.id);
            load();
            notify({
              message: edited
                ? "Assessment updated."
                : "Assessment created. Enter marks below.",
            });
          }}
        />
      )}
    </section>
  );
}

export function Results({ role, notify }) {
  return role === "teacher" ? (
    <TeacherResults notify={notify} />
  ) : (
    <LearnerResults role={role} />
  );
}
