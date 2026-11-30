import { useCallback, useEffect, useId, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  TextField,
} from "@mui/material";
import { api } from "../../services/api.js";
import { ConfirmDialog } from "../../components/Controls.jsx";
import { classLabel } from "../../components/ChildSwitcher.jsx";
import { formatDay } from "../../utils/schoolDates.js";
import { PublishStatus, problemFor } from "./parts.jsx";
import { LoadingBlock } from "../../components/Loading.jsx";

const toDraft = (students) =>
  Object.fromEntries(
    students.map((s) => [
      s.id,
      { score: s.score === null ? "" : String(s.score), absent: s.absent },
    ]),
  );

function scoreError(text, max) {
  if (text === "") return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) return "Enter a number.";
  if (n > max) return "Above " + max + ".";
  if (Math.round(n * 100) !== n * 100) return "Two decimals at most.";
  return null;
}

/** Teacher marks entry for one assessment: save draft, then publish. */
export function MarksSheet({ id, onClose, onEdit, onChanged, notify }) {
  const titleId = useId();
  const [a, setA] = useState(null);
  const [draft, setDraft] = useState({});
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);

  const load = useCallback(async () => {
    setProblem(null);
    try {
      const { data } = await api.get("/assessments/" + id);
      setA(data.assessment);
      setDraft(toDraft(data.assessment.students));
    } catch (error) {
      setProblem(problemFor(error));
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const changed = a
    ? a.students.filter((s) => {
        const d = draft[s.id];
        const score = d.score === "" ? null : Number(d.score);
        return d.absent !== s.absent || (!d.absent && score !== s.score);
      })
    : [];
  const invalid = a
    ? a.students.some(
        (s) => !draft[s.id].absent && scoreError(draft[s.id].score, a.maxMarks),
      )
    : false;

  async function run(action, message) {
    setBusy(true);
    setProblem(null);
    try {
      const result = await action();
      if (result?.data?.assessment) {
        setA(result.data.assessment);
        setDraft(toDraft(result.data.assessment.students));
      }
      notify({ message });
      onChanged();
      return true;
    } catch (error) {
      setProblem(problemFor(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    run(
      () =>
        api.put("/assessments/" + id + "/marks", {
          version: a.version,
          entries: changed.map((s) => {
            const d = draft[s.id];
            return {
              studentId: s.id,
              score: d.absent || d.score === "" ? null : Number(d.score),
              absent: d.absent,
            };
          }),
        }),
      "Marks saved as a draft.",
    );
  const publish = () =>
    run(
      () => api.post("/assessments/" + id + "/publish", { version: a.version }),
      a.status === "published"
        ? "Corrections published."
        : "Results published.",
    );
  const remove = async () => {
    if (
      await run(
        () =>
          api.post("/assessments/" + id + "/delete", { version: a.version }),
        "Draft assessment deleted.",
      )
    )
      onClose();
  };

  const set = (sid, patch) =>
    setDraft((d) => ({ ...d, [sid]: { ...d[sid], ...patch } }));
  const canPublish =
    a && !changed.length && (a.status === "draft" || a.unpublishedChanges);

  return (
    <>
      <Dialog
        open={!confirm}
        onClose={busy ? undefined : onClose}
        aria-labelledby={titleId}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle id={titleId}>{a?.name ?? "Assessment"}</DialogTitle>
        <DialogContent className="form-grid">
          {problem && (
            <Alert
              severity="error"
              role="alert"
              action={
                <Button color="inherit" onClick={load}>
                  Reload
                </Button>
              }
            >
              {problem}
            </Alert>
          )}
          {!a && !problem && (
            <LoadingBlock label="Loading…" variant="table" rows={4} />
          )}
          {a && (
            <>
              <div className="sheet-head">
                <p className="muted-line">
                  {classLabel(a.schoolClass)} — {a.subjectName} ·{" "}
                  {a.categoryLabel} ·{" "}
                  {formatDay(a.date, {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}{" "}
                  · Out of {a.maxMarks}, pass {a.passMarks}
                </p>
                <PublishStatus assessment={a} />
              </div>
              {a.status === "published" && a.unpublishedChanges && (
                <Alert severity="warning">
                  Students and parents still see the last published marks.
                  Publish again to show your corrections.
                </Alert>
              )}
              <p className="register-counts" aria-live="polite">
                Entered {a.summary.entered} of {a.summary.students} · Absent{" "}
                {a.summary.absent} · Average {a.summary.average ?? "—"} · Passed{" "}
                {a.summary.passed}
              </p>
              <ul className="roster-list">
                {a.students.map((s) => {
                  const d = draft[s.id];
                  const err = d.absent ? null : scoreError(d.score, a.maxMarks);
                  return (
                    <li key={s.id} className="roster-row marks-row">
                      <div className="roster-name">
                        <strong>{s.name}</strong>
                        <span className="muted-line">
                          {d.absent
                            ? "Absent"
                            : d.score === ""
                              ? "Not entered"
                              : "Mark entered"}
                        </span>
                      </div>
                      <div className="marks-inputs">
                        <TextField
                          label="Marks"
                          type="number"
                          value={d.absent ? "" : d.score}
                          disabled={d.absent || busy}
                          onChange={(e) => set(s.id, { score: e.target.value })}
                          error={Boolean(err)}
                          helperText={
                            err || (d.absent ? " " : "out of " + a.maxMarks)
                          }
                          slotProps={{
                            htmlInput: {
                              min: 0,
                              max: a.maxMarks,
                              step: 0.5,
                              "aria-label": "Marks for " + s.name,
                            },
                          }}
                          size="small"
                        />
                        <FormControlLabel
                          control={
                            <Checkbox
                              checked={d.absent}
                              disabled={busy}
                              onChange={(e) =>
                                set(s.id, {
                                  absent: e.target.checked,
                                  score: e.target.checked ? "" : d.score,
                                })
                              }
                              slotProps={{
                                input: { "aria-label": "Absent: " + s.name },
                              }}
                            />
                          }
                          label="Absent"
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </DialogContent>
        <DialogActions className="sheet-actions">
          {a?.status === "draft" && (
            <Button
              color="error"
              onClick={() => setConfirm("delete")}
              disabled={busy}
            >
              Delete draft
            </Button>
          )}
          {a && (
            <Button onClick={() => onEdit(a)} disabled={busy}>
              Edit details
            </Button>
          )}
          <span className="spacer" />
          <Button onClick={onClose} disabled={busy}>
            Close
          </Button>
          {a && (
            <Button
              onClick={save}
              disabled={busy || !changed.length || invalid}
            >
              Save marks
            </Button>
          )}
          {a && (
            <Button
              variant="contained"
              onClick={() => setConfirm("publish")}
              disabled={busy || !canPublish}
              title={changed.length ? "Save your marks first" : undefined}
            >
              {a.status === "published"
                ? "Publish corrections"
                : "Publish results"}
            </Button>
          )}
        </DialogActions>
      </Dialog>
      <ConfirmDialog
        open={confirm === "publish"}
        title={
          a?.status === "published"
            ? "Publish corrections?"
            : "Publish results?"
        }
        detail="Students and parents will see these marks straight away."
        action="Publish"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          publish();
        }}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        title="Delete this draft?"
        detail="The assessment and its draft marks will be removed. This can't be undone."
        action="Delete draft"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          remove();
        }}
      />
    </>
  );
}
