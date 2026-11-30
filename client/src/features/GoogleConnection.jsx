import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert, Button, Chip } from "@mui/material";
import { ConfirmDialog } from "../components/Controls.jsx";
import { api } from "../services/api.js";
import { LoadingBlock } from "../components/Loading.jsx";

// Messages for ?google=<result> after Google sends the browser back.
const results = {
  connected: [
    "success",
    "Google account connected. Your calendar and tasks will fill in shortly.",
  ],
  denied: ["info", "Google connection cancelled. Nothing was shared."],
  no_access: [
    "warning",
    "Google didn't give access to Calendar or Tasks, so nothing was connected. Try again and tick the boxes Google shows.",
  ],
  expired: [
    "warning",
    "That Google sign-in took too long or was already used. Please try again.",
  ],
  signed_out: [
    "warning",
    "You were signed out during the Google sign-in. Please sign in and try again.",
  ],
  invalid: [
    "error",
    "That Google sign-in couldn't be checked. Please try again from this page.",
  ],
  failed: ["error", "Google sign-in didn't finish. Please try again."],
  unavailable: [
    "info",
    "Google Calendar and Tasks aren't set up by the school yet.",
  ],
};
const when = (iso) =>
  iso
    ? new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(iso))
    : "Not yet";

function syncText(g) {
  if (g.status === "reconnect_required") return "Reconnect needed";
  if (g.sync.failed) return g.sync.failed + " couldn't sync";
  if (g.sync.pending) return "Syncing (" + g.sync.pending + " waiting)";
  return "Up to date";
}

export function GoogleConnection({ role, notify }) {
  const [g, setG] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [params, setParams] = useSearchParams();
  const [result] = useState(() => params.get("google"));

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const { data } = await api.get("/integrations/google/status");
      setG(data.google);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    load();
    if (params.has("google")) {
      // Keep the message, drop the parameter from the address bar.
      const next = new URLSearchParams(params);
      next.delete("google");
      setParams(next, { replace: true });
    }
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function connect() {
    setBusy(true);
    try {
      const { data } = await api.post("/integrations/google/authorize");
      window.location.assign(data.url);
    } catch {
      notify({ message: "Couldn't start Google sign-in. Try again." });
      setBusy(false);
    }
  }
  async function act(path, message) {
    setBusy(true);
    try {
      const { data } = await api.post("/integrations/google/" + path);
      setG(data.google);
      notify({ message });
    } catch (error) {
      notify({
        message:
          error.response?.data?.error === "reconnect_required"
            ? "Reconnect your Google account first."
            : "That didn't work. Try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  const what =
    role === "student"
      ? "Your classes appear in Google Calendar and your homework in Google Tasks. Ticking homework done in either place updates both."
      : "Your child's classes appear in your Google Calendar. Nothing about marks or attendance is shared.";
  const notice = result && results[result];

  if (failed)
    return (
      <Alert severity="error">
        Google connection status couldn't be loaded.
      </Alert>
    );
  if (!g)
    return (
      <LoadingBlock
        label="Loading Google connection…"
        variant="list"
        rows={2}
      />
    );
  return (
    <>
      {notice && (
        <Alert severity={notice[0]} sx={{ mb: 2 }}>
          {notice[1]}
        </Alert>
      )}
      {!g.available ? (
        <p className="muted-line">
          Google Calendar and Tasks aren't set up by the school yet.
        </p>
      ) : !g.connected ? (
        <>
          <p style={{ marginBottom: 16 }}>{what}</p>
          <Button variant="contained" onClick={connect} disabled={busy}>
            Connect Google account
          </Button>
          <p className="muted-line" style={{ marginTop: 8 }}>
            This is separate from your school sign-in. You can disconnect at any
            time.
          </p>
        </>
      ) : (
        <>
          {g.status === "reconnect_required" && (
            <Alert
              severity="warning"
              sx={{ mb: 2 }}
              action={
                <Button color="inherit" onClick={connect} disabled={busy}>
                  Reconnect
                </Button>
              }
            >
              Google stopped accepting updates from One Step Ahead. Reconnect to
              continue. Nothing is lost meanwhile.
            </Alert>
          )}
          <dl className="google-facts">
            <dt>Account</dt>
            <dd>{g.googleEmail || "Google account"}</dd>
            <dt>Connected to</dt>
            <dd style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {g.services.calendar && (
                <Chip size="small" label="Google Calendar" />
              )}
              {g.services.tasks && <Chip size="small" label="Google Tasks" />}
            </dd>
            <dt>Status</dt>
            <dd>{syncText(g)}</dd>
            <dt>Last sync</dt>
            <dd>{when(g.lastSyncAt)}</dd>
          </dl>
          {g.sync.removedInGoogle > 0 && (
            <p className="muted-line">
              {g.sync.removedInGoogle} item(s) you deleted in Google stay
              deleted. Choose Sync again to bring them back.
            </p>
          )}
          <div
            style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}
          >
            <Button
              variant="outlined"
              onClick={() =>
                act("resync", "Sync started. Changes appear in Google shortly.")
              }
              disabled={busy || g.status !== "connected"}
            >
              Sync again
            </Button>
            <Button
              color="error"
              onClick={() => setConfirm(true)}
              disabled={busy}
            >
              Disconnect
            </Button>
          </div>
        </>
      )}
      <ConfirmDialog
        open={confirm}
        title="Disconnect Google?"
        detail="The One Step Ahead calendar and task list will be removed from your Google account. Your school records stay as they are."
        action="Disconnect"
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          act("disconnect", "Google account disconnected.");
        }}
      />
    </>
  );
}
