import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, TextField } from "@mui/material";
import { Sparkles } from "lucide-react";
import { ChoiceField, EmptyState } from "../components/Controls.jsx";
import { api } from "../services/api.js";
import { LoadingBlock, ThinkingDots } from "../components/Loading.jsx";

const problems = {
  ai_timeout: "The assistant took too long to answer.",
  ai_provider_error: "The assistant couldn't answer right now.",
  ai_busy: "The assistant is busy right now.",
  ai_blocked:
    "The assistant couldn't answer that question. Try asking it another way.",
  ai_quota: "You've used all of today's questions. Try again tomorrow.",
  ai_unavailable: "The assistant isn't set up by the school yet.",
  too_many_requests: "Please wait a minute before asking again.",
};
const classText = (c) => "Class " + c.grade + " " + c.section;

/** Shared provider status, for the Assistant page and "Improve with AI". */
export function useAiStatus(enabled = true) {
  const [ai, setAi] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    api
      .get("/ai/status")
      .then(({ data }) => live && setAi(data.ai))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [enabled]);
  return { ai, setAi, failed };
}

function Answer({ result, labels }) {
  return (
    <section className="panel assistant-answer" aria-live="polite">
      <h2 className="visually-hidden">Answer</h2>
      <p style={{ whiteSpace: "pre-line", margin: 0 }}>{result.answer}</p>
      {result.sources.length > 0 && (
        <>
          <h3 style={{ fontSize: "1rem", margin: "16px 0 8px" }}>
            From your school records
          </h3>
          <ul className="assistant-sources">
            {result.sources.map((s) => (
              <li key={s.ref}>
                <Link to={s.link}>
                  [{s.ref}] {s.label}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="muted-line" style={{ marginTop: 16 }}>
        Answered by {labels[result.provider] || result.provider}. AI can make
        mistakes: check the linked records before acting.
      </p>
    </section>
  );
}

export function Assistant({ role }) {
  const { ai, setAi, failed } = useAiStatus();
  const [provider, setProvider] = useState("");
  const [assignments, setAssignments] = useState([]);
  const [scope, setScope] = useState("");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [problem, setProblem] = useState(null);
  const teacher = role === "teacher";

  useEffect(() => {
    if (ai?.providers.length && !provider) setProvider(ai.providers[0].id);
  }, [ai, provider]);
  useEffect(() => {
    if (!teacher) return;
    api
      .get("/profile")
      .then(({ data }) => {
        const list = data.profile.assignments || [];
        setAssignments(list);
        if (list[0])
          setScope(list[0].schoolClass.id + ":" + list[0].subjectCode);
      })
      .catch(() => setAssignments([]));
  }, [teacher]);

  const labels = Object.fromEntries(
    (ai?.providers || []).map((p) => [p.id, p.label]),
  );

  async function ask(kind, using = provider) {
    setBusy(true);
    setProblem(null);
    setResult(null);
    const [classId, subjectCode] = scope.split(":");
    const body = {
      provider: using,
      ...(kind === "chat" ? { message: question.trim() } : {}),
      ...(teacher ? { classId, subjectCode } : {}),
    };
    try {
      const { data } = await api.post("/ai/" + kind, body, { timeout: 60000 });
      setResult(data.result);
      setAi((a) => a && { ...a, usedToday: a.usedToday + 1 });
    } catch (error) {
      const d = error.response?.data || {};
      setProblem({
        message: problems[d.error] || "Something went wrong. Please try again.",
        kind,
        alternatives: d.alternatives || [],
      });
    } finally {
      setBusy(false);
    }
  }

  if (failed)
    return <Alert severity="error">The assistant couldn't be loaded.</Alert>;
  if (!ai)
    return (
      <LoadingBlock label="Loading the assistant…" variant="cards" rows={1} />
    );
  if (!ai.available)
    return (
      <section className="panel">
        <EmptyState icon={Sparkles} title="Assistant not set up yet">
          The school hasn't turned on the AI assistant yet. Everything else
          works as usual.
        </EmptyState>
      </section>
    );

  const canAsk = !busy && (!teacher || scope);
  return (
    <>
      <section className="panel assistant-panel">
        <p style={{ marginTop: 0 }}>
          {teacher
            ? "Get a summary of one of your classes, or ask about its homework, classes and attendance. Students are never named."
            : "Ask about your homework, deadlines, classes and teacher messages. The assistant only sees your own school records."}
        </p>
        <div className="form-grid">
          {ai.providers.length > 1 && (
            <ChoiceField
              label="AI model"
              value={provider}
              onChange={setProvider}
              options={ai.providers.map((p) => ({
                value: p.id,
                label: p.label + " (" + p.model + ")",
              }))}
              fullWidth
            />
          )}
          {teacher && (
            <ChoiceField
              label="Class and subject"
              value={scope}
              onChange={setScope}
              options={assignments.map((a) => ({
                value: a.schoolClass.id + ":" + a.subjectCode,
                label: classText(a.schoolClass) + " — " + a.subjectCode,
              }))}
              fullWidth
            />
          )}
          <Button
            variant="contained"
            onClick={() => ask("summarize")}
            disabled={!canAsk}
            sx={{ justifySelf: "start" }}
          >
            {teacher ? "Summarise this class" : "What do I need to do?"}
          </Button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (question.trim()) ask("chat");
            }}
            style={{ display: "grid", gap: 8 }}
          >
            <TextField
              label="Ask a question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              slotProps={{ htmlInput: { maxLength: 1000 } }}
              multiline
              minRows={2}
              fullWidth
              helperText={
                teacher
                  ? "For example: Which homework is most overdue?"
                  : "For example: When is my Maths homework due?"
              }
            />
            <Button
              type="submit"
              variant="outlined"
              disabled={!canAsk || !question.trim()}
              sx={{ justifySelf: "start" }}
            >
              Ask
            </Button>
          </form>
        </div>
        <p className="muted-line" style={{ marginBottom: 0 }}>
          {ai.usedToday} of {ai.dailyLimit} questions used today.
        </p>
      </section>
      {busy && <ThinkingDots />}
      {problem && (
        <Alert
          severity="warning"
          sx={{ mt: 2 }}
          action={
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Button color="inherit" onClick={() => ask(problem.kind)}>
                Try again
              </Button>
              {problem.alternatives.map((id) => (
                <Button
                  key={id}
                  color="inherit"
                  onClick={() => {
                    setProvider(id);
                    ask(problem.kind, id);
                  }}
                >
                  Try {labels[id] || id}
                </Button>
              ))}
            </div>
          }
        >
          {problem.message}
        </Alert>
      )}
      {result && (
        <div style={{ marginTop: 16 }}>
          <Answer result={result} labels={labels} />
        </div>
      )}
    </>
  );
}
