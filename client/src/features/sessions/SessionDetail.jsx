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
import { cancelSession } from "../../app/store.js";
import { classLabel } from "../../components/ChildSwitcher.jsx";
import { longDay } from "../../utils/schoolDates.js";
import { SessionStatus, timeRange } from "./parts.jsx";
import { serverMessage } from "./SessionForm.jsx";

function CancelDialog({ session, onClose, onDone }) {
  const dispatch = useDispatch();
  const titleId = useId();
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState(null);
  const [saving, setSaving] = useState(false);
  async function confirm() {
    setSaving(true);
    setProblem(null);
    try {
      await dispatch(
        cancelSession({
          id: session.id,
          version: session.version,
          reason: reason.trim(),
        }),
      ).unwrap();
      onDone();
    } catch (failure) {
      setProblem(serverMessage(failure));
      setSaving(false);
    }
  }
  return (
    <Dialog
      open
      onClose={saving ? undefined : onClose}
      aria-labelledby={titleId}
    >
      <DialogTitle id={titleId}>Cancel this class?</DialogTitle>
      <DialogContent className="form-grid">
        <p>
          {session.subjectName} on {longDay(session.date)} at{" "}
          {timeRange(session)} will be marked as cancelled. Students and parents
          will still see it, labelled Cancelled.
        </p>
        {problem && <Alert severity="error">{problem}</Alert>}
        <TextField
          label="Reason (optional)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          slotProps={{ htmlInput: { maxLength: 300 } }}
          size="small"
          fullWidth
        />
      </DialogContent>
      <DialogActions>
        <Button autoFocus onClick={onClose} disabled={saving}>
          Keep class
        </Button>
        <Button
          variant="contained"
          color="error"
          onClick={confirm}
          disabled={saving}
          loading={saving}
          loadingPosition="start"
        >
          {saving ? "Cancelling…" : "Cancel class"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function SessionDetail({ session, canManage, onClose, onEdit, notify }) {
  const titleId = useId();
  const [cancelling, setCancelling] = useState(false);
  const editable =
    canManage && ["scheduled", "ongoing"].includes(session.status);
  const cancellable = canManage && session.status === "scheduled";
  return (
    <>
      <Dialog
        open={!cancelling}
        onClose={onClose}
        aria-labelledby={titleId}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle id={titleId}>
          {session.subjectName}: {session.topic}
        </DialogTitle>
        <DialogContent>
          <dl className="detail-list">
            <dt>Status</dt>
            <dd>
              <SessionStatus status={session.status} />
            </dd>
            <dt>When</dt>
            <dd>
              {longDay(session.date)}, {timeRange(session)}
              {session.recurring && " (weekly class)"}
            </dd>
            <dt>Class</dt>
            <dd>{classLabel(session.schoolClass)}</dd>
            <dt>Teacher</dt>
            <dd>{session.teacher || "Not recorded"}</dd>
            {session.description && (
              <>
                <dt>Notes</dt>
                <dd className="pre-line">{session.description}</dd>
              </>
            )}
            {session.status === "cancelled" && (
              <>
                <dt>Reason</dt>
                <dd>{session.cancelReason || "No reason given"}</dd>
              </>
            )}
          </dl>
        </DialogContent>
        <DialogActions>
          {cancellable && (
            <Button color="error" onClick={() => setCancelling(true)}>
              Cancel class
            </Button>
          )}
          <span className="spacer" />
          {editable && <Button onClick={() => onEdit(session)}>Edit</Button>}
          <Button variant="contained" onClick={onClose}>
            Done
          </Button>
        </DialogActions>
      </Dialog>
      {cancelling && (
        <CancelDialog
          session={session}
          onClose={() => setCancelling(false)}
          onDone={() => {
            notify({ message: "Class cancelled." });
            onClose();
          }}
        />
      )}
    </>
  );
}
