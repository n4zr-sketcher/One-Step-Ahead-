import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  TextField,
} from "@mui/material";
import { Mail, Plus } from "lucide-react";
import { ChoiceField, EmptyState } from "../components/Controls.jsx";
import { api } from "../services/api.js";
import { useAiStatus } from "./Assistant.jsx";
import { LoadingBlock } from "../components/Loading.jsx";

const audienceLabel = {
  everyone: "Students and parents",
  students: "Students only",
  parents: "Parents only",
};
const sentAt = (iso) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
const classText = (c) => (c ? "Class " + c.grade + " " + c.section : "");

export function MessageCard({ message, teacher = false }) {
  return (
    <article className="panel" style={{ marginBottom: 16 }}>
      <div className="section-line">
        <h2 style={{ margin: 0, fontSize: "1.1rem" }}>{message.title}</h2>
        {message.important && (
          // Fixed colours keep this readable (AA) in light and dark themes.
          <Chip
            size="small"
            label="Important"
            sx={{ bgcolor: "#fde7c4", color: "#5c3900", fontWeight: 700 }}
          />
        )}
      </div>
      <p className="muted-line">
        {[
          message.subjectName,
          classText(message.schoolClass),
          teacher ? audienceLabel[message.audience] : message.teacherName,
          sentAt(message.createdAt),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <p style={{ whiteSpace: "pre-line", marginBottom: 0 }}>{message.body}</p>
    </article>
  );
}

const blank = {
  assignment: "",
  title: "",
  body: "",
  audience: "everyone",
  important: false,
};

/** "Improve with AI": a suggested wording the teacher may use or ignore. */
function ImproveWithAi({ body, onUse }) {
  const { ai } = useAiStatus();
  const [busy, setBusy] = useState(false);
  const [suggestion, setSuggestion] = useState(null);
  const [problem, setProblem] = useState("");
  if (!ai?.available) return null;
  async function improve() {
    setBusy(true);
    setProblem("");
    setSuggestion(null);
    try {
      const { data } = await api.post(
        "/ai/rewrite",
        { provider: ai.providers[0].id, draft: body.trim() },
        { timeout: 60000 },
      );
      setSuggestion(data.result.draft);
    } catch (error) {
      setProblem(
        error.response?.data?.error === "ai_quota"
          ? "You've used all of today's AI requests."
          : "The assistant couldn't suggest wording right now.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <Button
        variant="outlined"
        onClick={improve}
        disabled={busy || !body.trim()}
        loading={busy}
        loadingPosition="start"
        sx={{ justifySelf: "start" }}
      >
        {busy ? "Improving…" : "Improve with AI"}
      </Button>
      {problem && <Alert severity="warning">{problem}</Alert>}
      {suggestion && (
        <div className="panel" role="region" aria-label="Suggested wording">
          <p className="muted-line" style={{ marginTop: 0 }}>
            Suggested wording. Check it before using; nothing is sent until you
            press Send message.
          </p>
          <p style={{ whiteSpace: "pre-line" }}>{suggestion}</p>
          <div style={{ display: "flex", gap: 8 }}>
            <Button
              variant="contained"
              onClick={() => {
                onUse(suggestion);
                setSuggestion(null);
              }}
            >
              Use this wording
            </Button>
            <Button onClick={() => setSuggestion(null)}>Keep mine</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Compose({ open, assignments, onClose, onSent, notify }) {
  const [values, setValues] = useState(blank);
  const [preview, setPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const set = (k) => (v) => setValues((s) => ({ ...s, [k]: v }));
  const options = [
    { value: "", label: "Choose a class and subject" },
    ...assignments.map((a) => ({
      value: a.schoolClass.id + ":" + a.subjectCode,
      label: classText(a.schoolClass) + " — " + a.subjectCode,
    })),
  ];
  const ready = values.assignment && values.title.trim() && values.body.trim();
  function close() {
    setValues(blank);
    setPreview(false);
    setProblem("");
    onClose();
  }
  async function send() {
    const [classId, subjectCode] = values.assignment.split(":");
    setSending(true);
    setProblem("");
    try {
      const { data } = await api.post("/announcements", {
        classId,
        subjectCode,
        title: values.title.trim(),
        body: values.body.trim(),
        audience: values.audience,
        important: values.important,
      });
      notify({
        message: !values.important
          ? "Message posted."
          : data.emailDelivery === "ready"
            ? "Message posted. Email is queued for families who allow it."
            : "Message posted. School email is unavailable, so no email was sent.",
      });
      onSent();
      close();
    } catch (error) {
      setProblem(
        error.response?.status === 404
          ? "You can only message classes you teach."
          : "The message was not sent. Try again.",
      );
      setPreview(false);
    } finally {
      setSending(false);
    }
  }
  const chosen = assignments.find(
    (a) => a.schoolClass.id + ":" + a.subjectCode === values.assignment,
  );
  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="sm">
      <DialogTitle>
        {preview ? "Check your message" : "New message"}
      </DialogTitle>
      <DialogContent className="form-grid">
        {problem && (
          <Alert severity="error" role="alert">
            {problem}
          </Alert>
        )}
        {preview ? (
          <>
            <MessageCard
              teacher
              message={{
                title: values.title.trim(),
                body: values.body.trim(),
                important: values.important,
                audience: values.audience,
                subjectName: chosen?.subjectCode,
                schoolClass: chosen?.schoolClass,
                createdAt: new Date().toISOString(),
              }}
            />
            <p className="muted-line">
              {values.important
                ? "Important messages are also emailed to families who allow teacher message email."
                : "This message appears in the app only."}
            </p>
          </>
        ) : (
          <>
            <ChoiceField
              label="Class and subject"
              value={values.assignment}
              onChange={set("assignment")}
              options={options}
              fullWidth
            />
            <ChoiceField
              label="Send to"
              value={values.audience}
              onChange={set("audience")}
              options={Object.entries(audienceLabel).map(([value, label]) => ({
                value,
                label,
              }))}
              fullWidth
            />
            <TextField
              label="Title"
              value={values.title}
              onChange={(e) => set("title")(e.target.value)}
              slotProps={{ htmlInput: { maxLength: 120 } }}
              size="small"
              fullWidth
            />
            <TextField
              label="Message"
              value={values.body}
              onChange={(e) => set("body")(e.target.value)}
              slotProps={{ htmlInput: { maxLength: 2000 } }}
              multiline
              minRows={4}
              fullWidth
            />
            <ImproveWithAi body={values.body} onUse={set("body")} />
            <FormControlLabel
              control={
                <Checkbox
                  checked={values.important}
                  onChange={(e) => set("important")(e.target.checked)}
                />
              }
              label="Important (also send by email)"
            />
          </>
        )}
      </DialogContent>
      <DialogActions>
        {preview ? (
          <>
            <Button onClick={() => setPreview(false)} disabled={sending}>
              Edit
            </Button>
            <Button
              variant="contained"
              onClick={send}
              disabled={sending}
              loading={sending}
              loadingPosition="start"
            >
              {sending ? "Sending…" : "Send message"}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={close}>Cancel</Button>
            <Button
              variant="contained"
              onClick={() => setPreview(true)}
              disabled={!ready}
            >
              Preview
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}

export function Messages({ role, notify }) {
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [assignments, setAssignments] = useState([]);
  const [composing, setComposing] = useState(false);
  const teacher = role === "teacher";
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const { data } = await api.get("/announcements");
      setItems(data.announcements);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!teacher) return;
    api
      .get("/profile")
      .then(({ data }) => setAssignments(data.profile.assignments || []))
      .catch(() => setAssignments([]));
  }, [teacher]);
  return (
    <>
      {teacher && (
        <div className="section-line" style={{ marginBottom: 16 }}>
          <p className="muted-line">Messages you have sent to your classes.</p>
          <Button
            variant="contained"
            startIcon={<Plus size={18} />}
            onClick={() => setComposing(true)}
            disabled={!assignments.length}
          >
            New message
          </Button>
        </div>
      )}
      {failed ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" onClick={load}>
              Try again
            </Button>
          }
        >
          Messages could not be loaded.
        </Alert>
      ) : !items ? (
        <LoadingBlock label="Loading messages…" variant="list" rows={3} />
      ) : !items.length ? (
        <section className="panel">
          <EmptyState icon={Mail} title="No messages yet">
            {teacher
              ? "Messages you send will appear here."
              : "Messages from teachers will appear here."}
          </EmptyState>
        </section>
      ) : (
        items.map((m) => (
          <MessageCard key={m.id} message={m} teacher={teacher} />
        ))
      )}
      {teacher && (
        <Compose
          open={composing}
          assignments={assignments}
          onClose={() => setComposing(false)}
          onSent={load}
          notify={notify}
        />
      )}
    </>
  );
}
