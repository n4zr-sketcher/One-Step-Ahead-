import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { TextField, Button, Alert } from "@mui/material";
import { choices, useAppearance } from "../theme/Appearance.jsx";
import { ChoiceField } from "../components/Controls.jsx";
import { api } from "../services/api.js";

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
            sx={{ justifySelf: "flex-start" }}
          >
            Save name
          </Button>
        </form>
      </section>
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
