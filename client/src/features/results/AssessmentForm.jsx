import { useId, useState } from "react";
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
import { todayKey } from "../../utils/schoolDates.js";
import { assignmentOptions } from "../sessions/SessionForm.jsx";
import { problemFor } from "./parts.jsx";

export const categories = [
  { value: "class_test", label: "Class test" },
  { value: "unit_test", label: "Unit test" },
  { value: "term_exam", label: "Term exam" },
  { value: "assignment", label: "Assignment" },
  { value: "project", label: "Project" },
  { value: "practical", label: "Practical" },
];

function check(v) {
  const e = {};
  const max = Number(v.maxMarks);
  const pass = Number(v.passMarks);
  if (!v.assignment) e.assignment = "Choose a class and subject.";
  if (!v.name.trim()) e.name = "Enter a name, for example Unit test 1.";
  if (!v.date) e.date = "Choose the date.";
  if (!Number.isInteger(max) || max < 1 || max > 1000)
    e.maxMarks = "Enter a whole number from 1 to 1000.";
  if (v.passMarks === "" || !(pass >= 0)) e.passMarks = "Enter the pass marks.";
  else if (pass > max)
    e.passMarks = "Pass marks can't be more than the maximum.";
  return e;
}

export function AssessmentForm({ assessment, classes, onClose, onSaved }) {
  const titleId = useId();
  const options = assignmentOptions(classes);
  const editing = Boolean(assessment);
  const [values, setValues] = useState(() =>
    editing
      ? {
          assignment: assessment.schoolClass.id + "|" + assessment.subjectCode,
          category: assessment.category,
          name: assessment.name,
          date: assessment.date,
          maxMarks: String(assessment.maxMarks),
          passMarks: String(assessment.passMarks),
        }
      : {
          assignment: options[0]?.value ?? "",
          category: "unit_test",
          name: "",
          date: todayKey(),
          maxMarks: "50",
          passMarks: "17",
        },
  );
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [saving, setSaving] = useState(false);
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
    const body = {
      category: values.category,
      name: values.name.trim(),
      date: values.date,
      maxMarks: Number(values.maxMarks),
      passMarks: Number(values.passMarks),
    };
    try {
      const { data } = editing
        ? await api.patch("/assessments/" + assessment.id, {
            version: assessment.version,
            ...body,
          })
        : await api.post("/assessments", { classId, subjectCode, ...body });
      onSaved(data.assessment, editing);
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
          {editing ? "Edit assessment" : "New assessment"}
        </DialogTitle>
        <DialogContent className="form-grid">
          {problem && (
            <Alert severity="error" role="alert">
              {problem}
            </Alert>
          )}
          {editing && assessment.status === "published" && (
            <Alert severity="info">
              Changes stay hidden from students and parents until you publish
              again.
            </Alert>
          )}
          {editing ? (
            <p className="muted-line">
              {classLabel(assessment.schoolClass)} — {assessment.subjectName}
            </p>
          ) : (
            <ChoiceField
              label="Class and subject"
              value={values.assignment}
              onChange={(assignment) =>
                setValues((v) => ({ ...v, assignment }))
              }
              options={options}
              error={errors.assignment}
              fullWidth
            />
          )}
          <div className="form-pair">
            <ChoiceField
              label="Category"
              value={values.category}
              onChange={(category) => setValues((v) => ({ ...v, category }))}
              options={categories}
              fullWidth
            />
            <TextField
              label="Date"
              type="date"
              value={values.date}
              onChange={field("date")}
              error={Boolean(errors.date)}
              helperText={errors.date}
              slotProps={{ inputLabel: { shrink: true } }}
              size="small"
              fullWidth
            />
          </div>
          <TextField
            label="Name"
            value={values.name}
            onChange={field("name")}
            error={Boolean(errors.name)}
            helperText={errors.name}
            slotProps={{ htmlInput: { maxLength: 80 } }}
            size="small"
            fullWidth
          />
          <div className="form-pair">
            <TextField
              label="Maximum marks"
              type="number"
              value={values.maxMarks}
              onChange={field("maxMarks")}
              error={Boolean(errors.maxMarks)}
              helperText={errors.maxMarks}
              slotProps={{ htmlInput: { min: 1, max: 1000, step: 1 } }}
              size="small"
              fullWidth
            />
            <TextField
              label="Pass marks"
              type="number"
              value={values.passMarks}
              onChange={field("passMarks")}
              error={Boolean(errors.passMarks)}
              helperText={errors.passMarks}
              slotProps={{ htmlInput: { min: 0, step: 0.5 } }}
              size="small"
              fullWidth
            />
          </div>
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
            {saving
              ? "Saving…"
              : editing
                ? "Save changes"
                : "Create assessment"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
