import { useCallback, useEffect, useId, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";
import { NotebookPen, Plus, School, UserRoundSearch } from "lucide-react";
import { fetchDashboard } from "../app/store.js";
import { ConfirmDialog, EmptyState } from "../components/Controls.jsx";
import {
  ChildSwitcher,
  classLabel,
  useSelectedChild,
} from "../components/ChildSwitcher.jsx";
import { api } from "../services/api.js";
import {
  HomeworkCard,
  ProgressStatus,
  countsText,
  dueText,
  problemFor,
} from "./homework/parts.jsx";
import { HomeworkForm } from "./homework/HomeworkForm.jsx";
import { LoadingBlock } from "../components/Loading.jsx";

/** Load a list from the API with loading and failure states. */
function useList(path, params, enabled = true) {
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify(params);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const { data } = await api.get(path, { params: JSON.parse(key) });
      setItems(data.homework);
    } catch {
      setFailed(true);
    }
  }, [path, key]);
  useEffect(() => {
    if (!enabled) return;
    setItems(null);
    load();
  }, [enabled, load]);
  return { items, failed, load };
}

function ListState({ failed, items, load, empty, children }) {
  if (failed)
    return (
      <Alert
        severity="error"
        action={
          <Button color="inherit" onClick={load}>
            Try again
          </Button>
        }
      >
        Homework could not be loaded. Check your connection and try again.
      </Alert>
    );
  if (!items)
    return <LoadingBlock label="Loading homework…" variant="list" rows={3} />;
  if (!items.length) return empty;
  return children;
}

/* ── Teacher ───────────────────────────────────────────────────────── */

function TeacherDetail({ id, onClose, onEdit, onRemoved, notify }) {
  const titleId = useId();
  const [hw, setHw] = useState(null);
  const [problem, setProblem] = useState(null);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    api
      .get("/homework/" + id)
      .then(({ data }) => setHw(data.homework))
      .catch((error) => setProblem(problemFor(error)));
  }, [id]);
  async function remove() {
    setConfirm(false);
    try {
      await api.post("/homework/" + id + "/remove", { version: hw.version });
      notify({ message: "Homework removed." });
      onRemoved();
    } catch (error) {
      setProblem(problemFor(error));
    }
  }
  return (
    <>
      <Dialog
        open={!confirm}
        onClose={onClose}
        aria-labelledby={titleId}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle id={titleId}>{hw?.title ?? "Homework"}</DialogTitle>
        <DialogContent className="form-grid">
          {problem && <Alert severity="error">{problem}</Alert>}
          {!hw && !problem && (
            <LoadingBlock label="Loading…" variant="line" rows={1} />
          )}
          {hw && (
            <>
              <dl className="detail-list">
                <dt>Class</dt>
                <dd>
                  {classLabel(hw.schoolClass)} — {hw.subjectName}
                </dd>
                <dt>Due</dt>
                <dd>{dueText(hw).replace(/^Due /, "")}</dd>
                {hw.description && (
                  <>
                    <dt>Instructions</dt>
                    <dd className="pre-line">{hw.description}</dd>
                  </>
                )}
              </dl>
              <h3>Students</h3>
              <ul className="roster-list">
                {hw.students.map((s) => (
                  <li key={s.id} className="roster-row">
                    <div className="roster-name">
                      <strong>{s.name}</strong>
                      {s.completedLate && (
                        <span className="muted-line">
                          Finished after the due time
                        </span>
                      )}
                    </div>
                    <ProgressStatus status={s.status} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </DialogContent>
        <DialogActions>
          {hw && (
            <Button color="error" onClick={() => setConfirm(true)}>
              Remove
            </Button>
          )}
          <span className="spacer" />
          {hw && <Button onClick={() => onEdit(hw)}>Edit</Button>}
          <Button variant="contained" onClick={onClose}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
      <ConfirmDialog
        open={confirm}
        title="Remove this homework?"
        detail="Students and parents will no longer see it. Their progress is kept in the school record."
        action="Remove homework"
        onCancel={() => setConfirm(false)}
        onConfirm={remove}
      />
    </>
  );
}

function TeacherHomework({ notify }) {
  const dispatch = useDispatch();
  const dash = useSelector((state) => state.dashboard);
  const classes = dash.data?.role === "teacher" ? dash.data.classes : null;
  const { items, failed, load } = useList("/homework", {});
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null);
  useEffect(() => {
    if (dash.status === "idle") dispatch(fetchDashboard());
  }, [dispatch, dash.status]);
  if (classes && !classes.length)
    return (
      <section className="panel">
        <EmptyState icon={School} title="No classes assigned yet">
          You can set homework once the school assigns you a class.
        </EmptyState>
      </section>
    );
  return (
    <section
      className="panel homework-panel"
      aria-labelledby="homework-heading"
    >
      <div className="sessions-toolbar">
        <h2 id="homework-heading">Homework you've set</h2>
        <Button
          variant="contained"
          startIcon={<Plus size={18} aria-hidden="true" />}
          onClick={() => setForm({})}
          disabled={!classes}
        >
          Set homework
        </Button>
      </div>
      <ListState
        failed={failed}
        items={items}
        load={load}
        empty={
          <EmptyState icon={NotebookPen} title="No homework set yet">
            Homework you set will appear here with each class's progress.
          </EmptyState>
        }
      >
        <div className="session-stack">
          {items?.map((hw) => (
            <HomeworkCard
              key={hw.id}
              hw={hw}
              showClass
              extra={countsText(hw.counts)}
              onOpen={(h) => setOpenId(h.id)}
            />
          ))}
        </div>
      </ListState>
      {openId && !form && (
        <TeacherDetail
          id={openId}
          onClose={() => setOpenId(null)}
          onEdit={(hw) => setForm({ hw })}
          onRemoved={() => {
            setOpenId(null);
            load();
          }}
          notify={notify}
        />
      )}
      {form && (
        <HomeworkForm
          hw={form.hw}
          classes={classes}
          onClose={() => setForm(null)}
          onSaved={(_, edited) => {
            setForm(null);
            setOpenId(null);
            load();
            notify({ message: edited ? "Homework updated." : "Homework set." });
          }}
        />
      )}
    </section>
  );
}

/* ── Students and parents ──────────────────────────────────────────── */

const filters = [
  { value: "all", label: "All" },
  { value: "pending", label: "To do" },
  { value: "overdue", label: "Overdue" },
  { value: "completed", label: "Done" },
];

function LearnerHomework({ role, notify }) {
  const dispatch = useDispatch();
  const dash = useSelector((state) => state.dashboard);
  const data = dash.data?.role === role ? dash.data : null;
  const kids = role === "parent" ? data?.children || [] : [];
  const child = useSelectedChild(kids);
  const [status, setStatus] = useState("all");
  const [busy, setBusy] = useState(null);
  const [problem, setProblem] = useState(null);
  const ready = role !== "parent" || Boolean(child);
  const params = {
    ...(status !== "all" ? { status } : {}),
    ...(role === "parent" && child ? { studentId: child.id } : {}),
  };
  const { items, failed, load } = useList("/homework", params, ready);
  useEffect(() => {
    if (dash.status === "idle") dispatch(fetchDashboard());
  }, [dispatch, dash.status]);

  async function toggle(hw) {
    const next = hw.progress.status === "completed" ? "pending" : "completed";
    setBusy(hw.id);
    setProblem(null);
    try {
      await api.put("/homework/" + hw.id + "/progress", {
        status: next,
        version: hw.progress.version,
      });
      notify({
        message:
          next === "completed" ? "Marked as done." : "Marked as not done.",
      });
      await load();
      dispatch(fetchDashboard());
    } catch (error) {
      setProblem(problemFor(error));
    } finally {
      setBusy(null);
    }
  }

  if (role === "parent" && data && !kids.length)
    return (
      <section className="panel">
        <EmptyState icon={UserRoundSearch} title="No linked child yet">
          Contact the school to verify the link to your child's account.
        </EmptyState>
      </section>
    );
  const empty = {
    all: "No homework has been set yet.",
    pending: "Nothing to do right now.",
    overdue: "Nothing is overdue.",
    completed: "No finished homework yet.",
  }[status];
  return (
    <div className="sessions-page">
      {role === "parent" && <ChildSwitcher kids={kids} />}
      <section className="panel homework-panel" aria-label="Homework">
        <ToggleButtonGroup
          exclusive
          size="small"
          value={status}
          onChange={(_, next) => next && setStatus(next)}
          aria-label="Show homework"
        >
          {filters.map((f) => (
            <ToggleButton key={f.value} value={f.value}>
              {f.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        {problem && <Alert severity="error">{problem}</Alert>}
        <ListState
          failed={failed}
          items={items}
          load={load}
          empty={<EmptyState icon={NotebookPen}>{empty}</EmptyState>}
        >
          <div className="session-stack">
            {items?.map((hw) => (
              <HomeworkCard
                key={hw.id}
                hw={hw}
                extra={hw.progress.completedLate ? "finished late" : undefined}
              >
                {hw.description && (
                  <p className="homework-notes pre-line">{hw.description}</p>
                )}
                {role === "student" && (
                  <Button
                    variant={
                      hw.progress.status === "completed" ? "text" : "contained"
                    }
                    onClick={() => toggle(hw)}
                    disabled={busy === hw.id}
                    aria-label={
                      (hw.progress.status === "completed"
                        ? "Mark as not done: "
                        : "Mark as done: ") + hw.title
                    }
                  >
                    {hw.progress.status === "completed"
                      ? "Mark as not done"
                      : "Mark as done"}
                  </Button>
                )}
              </HomeworkCard>
            ))}
          </div>
        </ListState>
      </section>
    </div>
  );
}

export function Homework({ role, notify }) {
  return role === "teacher" ? (
    <TeacherHomework notify={notify} />
  ) : (
    <LearnerHomework role={role} notify={notify} />
  );
}
