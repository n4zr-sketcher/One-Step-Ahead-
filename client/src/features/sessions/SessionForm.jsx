import { useId, useState } from "react";
import { useDispatch } from "react-redux";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from "@mui/material";
import { createSession, updateSession } from "../../app/store.js";
import { ChoiceField } from "../../components/Controls.jsx";
import { classLabel } from "../../components/ChildSwitcher.jsx";
import { longDay, todayKey } from "../../utils/schoolDates.js";

export function serverMessage(problem) {
  switch (problem?.error) {
    case "session_conflict":
      return (
        "This time clashes with another class on " +
        (problem.dates || []).map(longDay).join(", ") +
        ". Choose a different time."
      );
    case "session_in_past":
      return "That start time has already passed. Choose a later time.";
    case "invalid_time_range":
      return "The finish time must be after the start time.";
    case "invalid_time":
      return "That time does not exist on this date. Choose another time.";
    case "version_conflict":
      return "This class was changed somewhere else. Close this window and try again.";
    case "session_started":
      return "This class has already started, so its time can't change.";
    case "session_ended":
      return "This class has finished and can no longer be changed.";
    case "session_cancelled":
      return "This class was cancelled and can no longer be changed.";
    case "not_found":
      return "You can only schedule classes and subjects assigned to you.";
    case "network_error":
      return "You appear to be offline. Check your connection and try again.";
    default:
      return "The class could not be saved. Check the details and try again.";
  }
}

const repeatOptions = [
  { value: "0", label: "Does not repeat" },
  ...Array.from({ length: 12 }, (_, i) => ({
    value: String(i + 1),
    label: "Every week, " + (i + 2) + " classes in total",
  })),
];

/** Flatten dashboard classes into class + subject choices. */
export const assignmentOptions = (classes = []) =>
  classes.flatMap((c) =>
    c.subjects.map((s) => ({
      value: c.id + "|" + s.code,
      label: classLabel(c) + " — " + s.name,
    })),
  );

function initialValues(session, options) {
  if (session)
    return {
      assignment: session.schoolClass.id + "|" + session.subjectCode,
      date: session.date,
      startTime: session.startTime,
      endTime: session.endTime,
      topic: session.topic,
      description: session.description,
      repeatWeeks: "0",
    };
  return {
    assignment: options[0]?.value || "",
    date: todayKey(),
    startTime: "09:00",
    endTime: "09:45",
    topic: "",
    description: "",
    repeatWeeks: "0",
  };
}

function check(values, timeLocked) {
  const errors = {};
  if (!values.assignment) errors.assignment = "Choose a class and subject.";
  if (!values.topic.trim()) errors.topic = "Enter a topic for the class.";
  if (!timeLocked) {
    if (!values.date) errors.date = "Choose a date.";
    else if (values.date < todayKey())
      errors.date = "Choose today or a later date.";
    if (!values.startTime) errors.startTime = "Choose a start time.";
    if (!values.endTime) errors.endTime = "Choose a finish time.";
    else if (values.startTime && values.endTime <= values.startTime)
      errors.endTime = "The finish time must be after the start time.";
  }
  return errors;
}

export function SessionForm({ open, session, classes, onClose, onSaved }) {
  const dispatch = useDispatch();
  const titleId = useId();
  const options = assignmentOptions(classes);
  const [values, setValues] = useState(() => initialValues(session, options));
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [saving, setSaving] = useState(false);
  const editing = Boolean(session);
  const timeLocked = session?.status === "ongoing";
  const set = (key) => (value) => setValues((v) => ({ ...v, [key]: value }));
  const field = (key) => (e) => set(key)(e.target.value);

  async function submit(event) {
    event.preventDefault();
    const found = check(values, timeLocked);
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) return;
    setSaving(true);
    const [classId, subjectCode] = values.assignment.split("|");
    const details = {
      topic: values.topic.trim(),
      description: values.description.trim(),
    };
    const time = {
      date: values.date,
      startTime: values.startTime,
      endTime: values.endTime,
    };
    try {
      const result = editing
        ? await dispatch(
            updateSession({
              id: session.id,
              version: session.version,
              ...details,
              ...(timeLocked ? {} : time),
            }),
          ).unwrap()
        : await dispatch(
            createSession({
              classId,
              subjectCode,
              ...time,
              ...details,
              repeatWeeks: Number(values.repeatWeeks),
            }),
          ).unwrap();
      onSaved(result);
    } catch (failure) {
      setProblem(serverMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      aria-labelledby={titleId}
      fullWidth
      maxWidth="sm"
    >
      <form onSubmit={submit} noValidate>
        <DialogTitle id={titleId}>
          {editing ? "Edit class" : "Schedule a class"}
        </DialogTitle>
        <DialogContent className="form-grid">
          {problem && (
            <Alert severity="error" role="alert">
              {problem}
            </Alert>
          )}
          {editing ? (
            <p className="muted-line">
              {classLabel(session.schoolClass)} — {session.subjectName}
            </p>
          ) : options.length ? (
            <ChoiceField
              label="Class and subject"
              value={values.assignment}
              onChange={set("assignment")}
              options={options}
              error={errors.assignment}
              fullWidth
            />
          ) : (
            <Alert severity="info">
              You have no class assignments yet, so you can't schedule a class.
            </Alert>
          )}
          {timeLocked && (
            <Alert severity="info">
              This class has started, so only the topic and notes can change.
            </Alert>
          )}
          <TextField
            label="Date"
            type="date"
            value={values.date}
            onChange={field("date")}
            error={Boolean(errors.date)}
            helperText={errors.date}
            disabled={timeLocked}
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: { min: todayKey() },
            }}
            size="small"
            fullWidth
          />
          <div className="form-pair">
            <TextField
              label="Start time"
              type="time"
              value={values.startTime}
              onChange={field("startTime")}
              error={Boolean(errors.startTime)}
              helperText={errors.startTime}
              disabled={timeLocked}
              slotProps={{ inputLabel: { shrink: true } }}
              size="small"
              fullWidth
            />
            <TextField
              label="Finish time"
              type="time"
              value={values.endTime}
              onChange={field("endTime")}
              error={Boolean(errors.endTime)}
              helperText={errors.endTime}
              disabled={timeLocked}
              slotProps={{ inputLabel: { shrink: true } }}
              size="small"
              fullWidth
            />
          </div>
          <TextField
            label="Topic"
            value={values.topic}
            onChange={field("topic")}
            error={Boolean(errors.topic)}
            helperText={errors.topic || "For example: Fractions, Chapter 3"}
            slotProps={{ htmlInput: { maxLength: 120 } }}
            size="small"
            fullWidth
          />
          <TextField
            label="Notes for students and parents (optional)"
            value={values.description}
            onChange={field("description")}
            multiline
            minRows={2}
            slotProps={{ htmlInput: { maxLength: 1000 } }}
            size="small"
            fullWidth
          />
          {!editing && (
            <ChoiceField
              label="Repeat"
              value={values.repeatWeeks}
              onChange={set("repeatWeeks")}
              options={repeatOptions}
              helper="Weekly classes are created together. If any week clashes, none are created."
              fullWidth
            />
          )}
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
            {saving ? "Saving…" : editing ? "Save changes" : "Schedule class"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
