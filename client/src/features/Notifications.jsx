import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Button, ToggleButton, ToggleButtonGroup } from "@mui/material";
import { Bell } from "lucide-react";
import { EmptyState } from "../components/Controls.jsx";
import { api } from "../services/api.js";
import { LoadingBlock } from "../components/Loading.jsx";

const when = (iso) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));

/** Unread count for the bell (null until first loaded), refreshed every minute and on demand. */
export function useUnreadCount(enabled) {
  const [unread, setUnread] = useState(null);
  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get("/notifications", {
        params: { status: "unread" },
      });
      setUnread(data.unread);
    } catch {
      // The bell just keeps its last count.
    }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("osa:notifications", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("osa:notifications", refresh);
    };
  }, [enabled, refresh]);
  return unread;
}
/**
 * Rings the bell when the unread count goes up. `ring` changes on every new
 * arrival (use it as a key to restart the animation); `message` words the
 * arrival for screen readers. The first count after loading rings silently.
 */
export function useBellRing(unread) {
  const [seen, setSeen] = useState(unread);
  const [ring, setRing] = useState(0);
  const [message, setMessage] = useState("");
  if (unread !== seen) {
    setSeen(unread);
    const added = (unread ?? 0) - (seen ?? 0);
    if (added > 0) {
      setRing((r) => r + 1);
      if (seen !== null)
        setMessage(
          added === 1 ? "1 new notification" : added + " new notifications",
        );
    }
  }
  return { ring, message };
}
const announce = () => window.dispatchEvent(new Event("osa:notifications"));

export function Notifications({ notify }) {
  const [filter, setFilter] = useState("all");
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const navigate = useNavigate();
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await api.get("/notifications", {
        params: { status: filter },
      });
      setData(res.data);
    } catch {
      setFailed(true);
    }
  }, [filter]);
  useEffect(() => {
    load();
  }, [load]);

  async function open(n) {
    if (!n.read) {
      try {
        await api.post("/notifications/" + n.id + "/read");
        announce();
      } catch {
        // Opening still works if marking fails.
      }
    }
    navigate(n.link);
  }
  async function readAll() {
    try {
      await api.post("/notifications/read-all");
      announce();
      notify({ message: "All notifications marked as read." });
      load();
    } catch {
      notify({ message: "Couldn't mark notifications as read. Try again." });
    }
  }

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
        Notifications could not be loaded.
      </Alert>
    );
  if (!data)
    return (
      <LoadingBlock label="Loading notifications…" variant="list" rows={4} />
    );
  return (
    <>
      <div className="section-line" style={{ marginBottom: 16 }}>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={filter}
          onChange={(_e, v) => v && setFilter(v)}
          aria-label="Show"
          sx={{
            "& .MuiToggleButton-root": { color: "text.secondary" },
            "& .MuiToggleButton-root.Mui-selected": { color: "text.primary" },
          }}
        >
          <ToggleButton value="all">All</ToggleButton>
          <ToggleButton value="unread">Unread ({data.unread})</ToggleButton>
        </ToggleButtonGroup>
        <Button onClick={readAll} disabled={!data.unread}>
          Mark all as read
        </Button>
      </div>
      {!data.notifications.length ? (
        <section className="panel">
          <EmptyState
            icon={Bell}
            title={
              filter === "unread"
                ? "You're all caught up"
                : "No notifications yet"
            }
          >
            Updates about classes, homework, attendance, results and teacher
            messages will appear here.
          </EmptyState>
        </section>
      ) : (
        <ul className="notification-list" aria-label="Notifications">
          {data.notifications.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                className={
                  "panel notification-item" + (n.read ? "" : " unread")
                }
                onClick={() => open(n)}
              >
                <span className="notification-title">
                  {!n.read && <span className="visually-hidden">Unread: </span>}
                  {n.title}
                </span>
                <span className="muted-line">{n.body}</span>
                <span className="muted-line">{when(n.createdAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
