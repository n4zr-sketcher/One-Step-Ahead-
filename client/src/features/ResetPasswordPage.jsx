import { useState, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button, TextField, Alert } from "@mui/material";
import { SchoolBrand } from "../components/SchoolBrand.jsx";
import { api } from "../services/api.js";

export default function ResetPasswordPage() {
  const location = useLocation();
  const token = useMemo(() => location.hash.replace("#", ""), [location.hash]);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const valid = password.length >= 12 && password === confirm;

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.post("/auth/reset-password", { token, password });
      setDone(true);
    } catch (err) {
      setError(
        err.response?.data?.error === "invalid_reset_link"
          ? "This reset link has expired or was already used. Request a new one."
          : "Password reset failed. Check your connection and try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <div className="welcome">
        <header className="welcome-header">
          <SchoolBrand />
        </header>
        <main className="welcome-main">
          <div className="auth-form">
            <Alert severity="warning">
              This reset link is invalid. Use the link from your email or
              request a new one.
            </Alert>
            <Button component={Link} to="/forgot-password">
              Request a new link
            </Button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="welcome">
      <header className="welcome-header">
        <SchoolBrand />
      </header>
      <main className="welcome-main">
        <section className="planner-cover welcome-cover">
          <div>
            <h1>Choose a new password</h1>
            <p>Enter a password with at least 12 characters.</p>
          </div>
        </section>
        {done ? (
          <div className="auth-form">
            <Alert severity="success">
              Your password has been reset. All existing sessions have been
              signed out.
            </Alert>
            <Button component={Link} to="/login" variant="contained">
              Sign in with your new password
            </Button>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
              label="New password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              fullWidth
              disabled={loading}
              helperText="At least 12 characters"
            />
            <TextField
              label="Confirm password"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              fullWidth
              disabled={loading}
              error={confirm.length > 0 && confirm !== password}
              helperText={
                confirm.length > 0 && confirm !== password
                  ? "Passwords do not match"
                  : undefined
              }
            />
            <Button
              type="submit"
              variant="contained"
              size="large"
              fullWidth
              disabled={loading || !valid}
            >
              Reset password
            </Button>
          </form>
        )}
      </main>
    </div>
  );
}
