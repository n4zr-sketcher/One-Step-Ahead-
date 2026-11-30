import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";
import { CheckCheck } from "lucide-react";
import { api } from "../../services/api.js";
import { closedText, statusLabel, statusOptions, tally } from "./parts.jsx";
import { LoadingBlock } from "../../components/Loading.jsx";

const problemText = {
  attendance_conflict:
    "Someone else updated this register while you were working. Reload to see the latest marks.",
  unknown_student: "The class list has changed. Reload and try again.",
  network_error: "You appear to be offline. Your marks aren't saved yet.",
};

/** Roster editor shared by the daily register and class-session attendance. */
export function Register({ query, notify }) {
  const [roster, setRoster] = useState(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState({});
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);
  const key = JSON.stringify(query);

  const load = useCallback(async () => {
    setFailed(false);
    setProblem(null);
    try {
      const { data } = await api.get("/attendance/roster", {
        params: JSON.parse(key),
      });
      setRoster(data.roster);
      setDraft(
        Object.fromEntries(data.roster.students.map((s) => [s.id, s.status])),
      );
      setReason("");
    } catch {
      setFailed(true);
    }
  }, [key]);

  useEffect(() => {
    setRoster(null);
    load();
  }, [load]);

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
        The class list could not be loaded. Check your connection and try again.
      </Alert>
    );
  if (!roster)
    return (
      <LoadingBlock label="Loading class list…" variant="table" rows={5} />
    );
  if (!roster.students.length)
    return (
      <Alert severity="info">There are no students in this class yet.</Alert>
    );

  const changed = roster.students.filter((s) => draft[s.id] !== s.status);
  const corrections = changed.filter((s) => s.status !== null);
  const counts = tally(Object.values(draft), {
    lateCountsAsPresent: true,
    leave: "exclude",
  });
  const unmarked = roster.students.length - counts.marked;

  async function submit() {
    setSaving(true);
    setProblem(null);
    try {
      const { data } = await api.put("/attendance/roster", {
        ...query,
        entries: changed.map((s) => ({
          studentId: s.id,
          status: draft[s.id],
          version: s.version,
        })),
        ...(corrections.length && reason.trim()
          ? { reason: reason.trim() }
          : {}),
      });
      setRoster(data.roster);
      setDraft(
        Object.fromEntries(data.roster.students.map((s) => [s.id, s.status])),
      );
      setReason("");
      notify({
        message: corrections.length
          ? "Attendance corrected."
          : "Attendance saved.",
      });
    } catch (error) {
      const code =
        error.response?.data?.error ?? (error.response ? "" : "network_error");
      setProblem({
        code,
        text: problemText[code] ?? "Attendance could not be saved. Try again.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="register">
      {roster.holiday && (
        <Alert severity="info">
          {roster.holiday} is a school holiday. {closedText.holiday}
        </Alert>
      )}
      {!roster.holiday && !roster.editable && (
        <Alert severity="info">{closedText[roster.closedReason]}</Alert>
      )}
      <p className="register-counts" aria-live="polite">
        {counts.marked} of {roster.students.length} marked · Present{" "}
        {counts.present} · Absent {counts.absent} · Late {counts.late} · Leave{" "}
        {counts.leave}
      </p>
      {roster.editable && (
        <Button
          startIcon={<CheckCheck size={18} aria-hidden="true" />}
          onClick={() =>
            setDraft(
              Object.fromEntries(roster.students.map((s) => [s.id, "present"])),
            )
          }
        >
          Mark everyone present
        </Button>
      )}
      <ul className="roster-list">
        {roster.students.map((s) => (
          <li key={s.id} className="roster-row">
            <div className="roster-name">
              <strong>{s.name}</strong>
              <span className="muted-line">
                {draft[s.id] !== s.status
                  ? s.status
                    ? "Changed from " + statusLabel(s.status)
                    : "Not saved yet"
                  : statusLabel(s.status)}
              </span>
            </div>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={draft[s.id]}
              disabled={!roster.editable || saving}
              onChange={(_, next) =>
                next && setDraft((d) => ({ ...d, [s.id]: next }))
              }
              aria-label={"Attendance for " + s.name}
            >
              {statusOptions.map((o) => (
                <ToggleButton key={o.value} value={o.value}>
                  {o.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </li>
        ))}
      </ul>
      {problem && (
        <Alert
          severity="error"
          action={
            problem.code === "attendance_conflict" ? (
              <Button color="inherit" onClick={load}>
                Reload
              </Button>
            ) : undefined
          }
        >
          {problem.text}
        </Alert>
      )}
      {roster.editable && (
        <>
          {corrections.length > 0 && (
            <TextField
              label="Reason for correction (optional)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              slotProps={{ htmlInput: { maxLength: 300 } }}
              size="small"
              fullWidth
            />
          )}
          <div className="register-actions">
            <span className="muted-line">
              {changed.length
                ? changed.length +
                  (changed.length === 1 ? " change" : " changes") +
                  " not saved"
                : unmarked
                  ? unmarked + " not marked yet"
                  : "All saved"}
            </span>
            <Button
              variant="contained"
              onClick={submit}
              disabled={!changed.length || saving}
              loading={saving}
              loadingPosition="start"
            >
              {saving ? "Saving…" : "Save attendance"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
