import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import {
  TextField,
  Button,
  Alert,
  FormControlLabel,
  FormGroup,
  Switch,
} from "@mui/material";
import { choices, useAppearance } from "../theme/Appearance.jsx";
import { ChoiceField } from "../components/Controls.jsx";
import { api } from "../services/api.js";
import { GoogleConnection } from "./GoogleConnection.jsx";
import { LoadingBlock } from "../components/Loading.jsx";

function AppearanceSection({ notify }) {
  const { preference, apply } = useAppearance();
  function change(value) {
    const previous = preference;
    const stored = apply(value);
    notify({
      message: stored
        ? "Appearance saved on this device."
        : "Appearance changed for this visit. Browser storage is unavailable.",
      undo: () => {
        const saved = apply(previous);
        notify({
          message: saved
            ? "Previous appearance restored."
            : "Previous appearance restored for this visit.",
        });
      },
    });
  }
  return (
    <ChoiceField
      label="Appearance"
      value={preference}
      onChange={change}
      options={choices.map((value) => ({
        value,
        label:
          value === "system"
            ? "Use system setting"
            : value === "light"
              ? "Light"
              : "Dark",
      }))}
      helper="System follows your device's light or dark appearance."
      fullWidth
    />
  );
}

const topics = [
  [
    "sessions",
    "Classes and sessions",
    "New, moved and cancelled classes, and reminders",
  ],
  ["homework", "Homework", "New or changed homework, and due-date reminders"],
  ["attendance", "Attendance alerts", "Absences and low-attendance warnings"],
  ["results", "Examination results", "When results are published or corrected"],
  ["messages", "Teacher messages", "Messages your teacher marks as important"],
];
const deliveryNotice = {
  disabled:
    "The school has not turned on email yet. Your choices are saved for when it does.",
  unavailable:
    "School email is unavailable at the moment. Your choices are saved.",
};

export function EmailSettings({ notify }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let live = true;
    api
      .get("/profile")
      .then((res) => live && setData(res.data.profile))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);
  async function save(change, message) {
    setSaving(true);
    try {
      const res = await api.patch("/profile", change);
      setData(res.data.profile);
      notify({ message });
    } catch {
      notify({ message: "Email settings were not saved. Try again." });
    } finally {
      setSaving(false);
    }
  }
  if (failed)
    return <Alert severity="error">Email settings could not be loaded.</Alert>;
  if (!data)
    return (
      <LoadingBlock label="Loading email settings…" variant="list" rows={2} />
    );
  if (data.role === "admin")
    return (
      <p className="muted-line">
        Admins receive only security email, such as password reset links.
      </p>
    );
  if (data.role === "teacher")
    return (
      <p className="muted-line">
        Teachers receive only security email, such as password reset links.
      </p>
    );
  const on = data.emailUpdates !== false;
  return (
    <>
      <FormControlLabel
        control={
          <Switch
            checked={data.inAppUpdates !== false}
            disabled={saving}
            onChange={(e) =>
              save(
                { inAppUpdates: e.target.checked },
                e.target.checked
                  ? "In-app notifications on."
                  : "In-app notifications off.",
              )
            }
          />
        }
        label="Show notifications in the app (the bell)"
      />
      <h3 style={{ margin: "16px 0 8px", fontSize: "1rem" }}>Email</h3>
      {deliveryNotice[data.emailDelivery] && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {deliveryNotice[data.emailDelivery]}
        </Alert>
      )}
      <FormControlLabel
        control={
          <Switch
            checked={on}
            disabled={saving}
            onChange={(e) =>
              save(
                { emailUpdates: e.target.checked },
                e.target.checked
                  ? "Email notifications on."
                  : "Email notifications off.",
              )
            }
          />
        }
        label="Send me email notifications"
      />
      <FormGroup sx={{ pl: 2, mt: 1 }} aria-label="Email topics">
        {topics.map(([key, label, hint]) => (
          <FormControlLabel
            key={key}
            sx={{ alignItems: "flex-start", mb: 1 }}
            control={
              <Switch
                size="small"
                checked={on && data.emailPreferences?.[key] !== false}
                disabled={saving || !on}
                onChange={(e) =>
                  save(
                    { emailPreferences: { [key]: e.target.checked } },
                    label + (e.target.checked ? " email on." : " email off."),
                  )
                }
              />
            }
            label={
              <span>
                {label}
                <br />
                <small className="muted-line">{hint}</small>
              </span>
            }
          />
        ))}
      </FormGroup>
      <p className="muted-line" style={{ marginBottom: 0 }}>
        Password reset and other security email is always sent.
      </p>
    </>
  );
}

function AuthenticatedProfile({ notify }) {
  const user = useSelector((state) => state.auth.user);
  const [name, setName] = useState(user?.name || "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (user?.name) setName(user.name);
  }, [user?.name]);

  async function handleSave(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed === user?.name) return;
    setSaving(true);
    setSaved(false);
    try {
      await api.patch("/profile", { name: trimmed });
      setSaved(true);
      notify({ message: "Name updated." });
    } catch {
      notify({ message: "Failed to update name. Try again." });
    } finally {
      setSaving(false);
    }
  }

  if (!user) return null;

  return (
    <>
      <section className="panel settings-panel">
        <h2>Account</h2>
        {saved && (
          <Alert severity="success" sx={{ mb: 2 }}>
            Name saved.
          </Alert>
        )}
        <form onSubmit={handleSave} style={{ display: "grid", gap: 16 }}>
          <TextField
            label="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            fullWidth
            size="small"
            disabled={saving}
          />
          <TextField
            label="Email"
            value={user.email}
            fullWidth
            size="small"
            disabled
            helperText="Contact the school to change your email address."
          />
          <TextField
            label="Role"
            value={user.role.charAt(0).toUpperCase() + user.role.slice(1)}
            fullWidth
            size="small"
            disabled
          />
          <Button
            type="submit"
            variant="contained"
            disabled={saving || !name.trim() || name.trim() === user.name}
            loading={saving}
            loadingPosition="start"
            sx={{ justifySelf: "flex-start" }}
          >
            Save name
          </Button>
        </form>
      </section>
      <section className="panel settings-panel" style={{ marginTop: 20 }}>
        <h2>Notifications</h2>
        <EmailSettings notify={notify} />
      </section>
      {(user.role === "student" || user.role === "parent") && (
        <section
          className="panel settings-panel"
          style={{ marginTop: 20 }}
          aria-labelledby="google-heading"
        >
          <h2 id="google-heading">
            Google Calendar{user.role === "student" ? " and Tasks" : ""}
          </h2>
          <GoogleConnection role={user.role} notify={notify} />
        </section>
      )}
      <section className="panel settings-panel" style={{ marginTop: 20 }}>
        <h2>Display preferences</h2>
        <AppearanceSection notify={notify} />
      </section>
    </>
  );
}

export function Profile({ notify, authenticated = false }) {
  if (authenticated) {
    return <AuthenticatedProfile notify={notify} />;
  }
  return (
    <section className="panel settings-panel">
      <h2>Display preferences</h2>
      <AppearanceSection notify={notify} />
    </section>
  );
}
