import { useEffect, useId, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from "@mui/material";
import { api } from "../../services/api.js";
import { ChoiceField } from "../../components/Controls.jsx";
import { classLabel } from "../../components/ChildSwitcher.jsx";
import { addDays, todayKey } from "../../utils/schoolDates.js";
import { assignmentOptions } from "../sessions/SessionForm.jsx";
import { shortDay, timeRange } from "../sessions/parts.jsx";
import { problemFor } from "./parts.jsx";

function initial(hw, options) {
  return hw
    ? {
        assignment: hw.schoolClass.id + "|" + hw.subjectCode,
        title: hw.title,
        description: hw.description,
        dueDate: hw.dueDate,
        dueTime: hw.dueTime ?? "",
        sessionId: hw.sessionId ?? "",
      }
    : {
        assignment: options[0]?.value ?? "",
        title: "",
        description: "",
        dueDate: addDays(todayKey(), 1),
        dueTime: "",
        sessionId: "",
      };
}

function check(v) {
  const errors = {};
  if (!v.assignment) errors.assignment = "Choose a class and subject.";
  if (!v.title.trim()) errors.title = "Enter a title.";
  if (!v.dueDate) errors.dueDate = "Choose a due date.";
  else if (v.dueDate < todayKey())
    errors.dueDate = "Choose today or a later date.";
  return errors;
}

/** Scheduled classes for the chosen class and subject, up to the due date. */
function useLinkableSessions(assignment, dueDate) {
  const [list, setList] = useState([]);
  useEffect(() => {
    let live = true;
    const [classId, subjectCode] = assignment.split("|");
    const from = todayKey();
    if (!classId || !dueDate || dueDate < from) {
      setList([]);
      return;
    }
    const to = dueDate > addDays(from, 61) ? addDays(from, 61) : dueDate;
    api
      .get("/sessions", { params: { from, to } })
      .then(({ data }) => {
        if (live)
          setList(
            data.sessions.filter(
              (s) =>
                s.schoolClass.id === classId &&
                s.subjectCode === subjectCode &&
                s.status !== "cancelled",
            ),
          );
      })
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, [assignment, dueDate]);
  return list;
}

export function HomeworkForm({ hw, classes, onClose, onSaved }) {
  const titleId = useId();
  const options = assignmentOptions(classes);
  const [values, setValues] = useState(() => initial(hw, options));
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [saving, setSaving] = useState(false);
  const sessions = useLinkableSessions(values.assignment, values.dueDate);
  const editing = Boolean(hw);
  const field = (key) => (e) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  async function submit(event) {
    event.preventDefault();
    const found = check(values);
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) return;
    setSaving(true);
    const [classId, subjectCode] = values.assignment.split("|");
    const common = {
      title: values.title.trim(),
      description: values.description.trim(),
      dueDate: values.dueDate,
    };
    try {
      const { data } = editing
        ? await api.patch("/homework/" + hw.id, {
            version: hw.version,
            ...common,
            dueTime: values.dueTime || null,
            sessionId: values.sessionId || null,
          })
        : await api.post("/homework", {
            classId,
            subjectCode,
            ...common,
            ...(values.dueTime ? { dueTime: values.dueTime } : {}),
            ...(values.sessionId ? { sessionId: values.sessionId } : {}),
          });
      onSaved(data.homework, editing);
    } catch (error) {
      setProblem(problemFor(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onClose={saving ? undefined : onClose}
      aria-labelledby={titleId}
      fullWidth
      maxWidth="sm"
    >
      <form onSubmit={submit} noValidate>
        <DialogTitle id={titleId}>
          {editing ? "Edit homework" : "Set homework"}
        </DialogTitle>
        <DialogContent className="form-grid">
          {problem && (
            <Alert severity="error" role="alert">
              {problem}
            </Alert>
          )}
          {editing ? (
            <p className="muted-line">
              {classLabel(hw.schoolClass)} — {hw.subjectName}
            </p>
          ) : (
            <ChoiceField
              label="Class and subject"
              value={values.assignment}
              onChange={(assignment) =>
                setValues((v) => ({ ...v, assignment, sessionId: "" }))
              }
              options={options}
              error={errors.assignment}
              fullWidth
            />
          )}
          <TextField
            label="Title"
            value={values.title}
            onChange={field("title")}
            error={Boolean(errors.title)}
            helperText={errors.title || "For example: Fractions worksheet"}
            slotProps={{ htmlInput: { maxLength: 120 } }}
            size="small"
            fullWidth
          />
          <TextField
            label="Instructions (optional)"
            value={values.description}
            onChange={field("description")}
            multiline
            minRows={3}
            slotProps={{ htmlInput: { maxLength: 2000 } }}
            size="small"
            fullWidth
          />
          <div className="form-pair">
            <TextField
              label="Due date"
              type="date"
              value={values.dueDate}
              onChange={field("dueDate")}
              error={Boolean(errors.dueDate)}
              helperText={errors.dueDate}
              slotProps={{
                inputLabel: { shrink: true },
                htmlInput: { min: todayKey() },
              }}
              size="small"
              fullWidth
            />
            <TextField
              label="Due time (optional)"
              type="time"
              value={values.dueTime}
              onChange={field("dueTime")}
              helperText="Leave empty for end of day."
              slotProps={{ inputLabel: { shrink: true } }}
              size="small"
              fullWidth
            />
          </div>
          <ChoiceField
            label="Linked class (optional)"
            value={values.sessionId}
            onChange={(sessionId) => setValues((v) => ({ ...v, sessionId }))}
            options={[
              { value: "", label: "Not linked to a class" },
              ...sessions.map((s) => ({
                value: s.id,
                label: shortDay(s.date) + ", " + timeRange(s) + " — " + s.topic,
              })),
              ...(values.sessionId &&
              !sessions.some((s) => s.id === values.sessionId)
                ? [{ value: values.sessionId, label: "Current linked class" }]
                : []),
            ]}
            helper="Scheduled classes in this subject up to the due date."
            fullWidth
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>
            Close
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={saving || (!editing && !options.length)}
            loading={saving}
            loadingPosition="start"
          >
            {saving ? "Saving…" : editing ? "Save changes" : "Set homework"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
