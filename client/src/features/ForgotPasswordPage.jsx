import { useState } from "react";
import { useDispatch } from "react-redux";
import { Link } from "react-router-dom";
import { Button, TextField, Alert } from "@mui/material";
import { SchoolBrand } from "../components/SchoolBrand.jsx";
import { forgotPassword } from "../app/store.js";

export default function ForgotPasswordPage() {
  const dispatch = useDispatch();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await dispatch(forgotPassword(email.trim().toLowerCase())).unwrap();
      setSent(true);
    } catch {
      setError(
        "Unable to send the reset link. Check your connection and try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="welcome">
      <header className="welcome-header">
        <SchoolBrand />
      </header>
      <main className="welcome-main">
        <section className="planner-cover welcome-cover">
          <div>
            <h1>Reset password</h1>
            <p>Enter your school email to receive a password reset link.</p>
          </div>
        </section>
        {sent ? (
          <div className="auth-form">
            <Alert severity="success">
              If that email belongs to an active account, a reset link has been
              sent. Check your inbox.
            </Alert>
            <Button component={Link} to="/login">
              Return to sign in
            </Button>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
              label="Email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              fullWidth
              disabled={loading}
            />
            <Button
              type="submit"
              variant="contained"
              size="large"
              fullWidth
              disabled={loading || !email}
            >
              Send reset link
            </Button>
            <Button
              component={Link}
              to="/login"
              size="small"
              sx={{ alignSelf: "flex-start" }}
            >
              Back to sign in
            </Button>
          </form>
        )}
      </main>
    </div>
  );
}
