import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Navigate, useLocation } from "react-router-dom";
import { Button, TextField, Alert, CircularProgress } from "@mui/material";
import { AuthLayout } from "../components/AuthLayout.jsx";
import { PasswordField } from "../components/PasswordField.jsx";
import { login, clearAuthError } from "../app/store.js";

export default function LoginPage() {
  const dispatch = useDispatch();
  const { status, error } = useSelector((state) => state.auth);
  const user = useSelector((state) => state.auth.user);
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  if (user) {
    const from = location.state?.from || "/";
    return <Navigate to={from} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    dispatch(clearAuthError());
    dispatch(login({ email: email.trim().toLowerCase(), password }));
  }

  const loading = status === "loading";

  return (
    <AuthLayout
      title="Sign in"
      lead="Use your school email and password to access your workspace."
    >
      <form
        className="auth-form"
        onSubmit={handleSubmit}
        noValidate
        autoComplete="on"
      >
        {error && (
          <Alert severity="error" onClose={() => dispatch(clearAuthError())}>
            {error.includes("401") || error.includes("unauthenticated")
              ? "Incorrect email or password."
              : "Sign-in failed. Check your connection and try again."}
          </Alert>
        )}
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          fullWidth
          disabled={loading}
          slotProps={{ htmlInput: { "aria-label": "Email" } }}
        />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          fullWidth
          disabled={loading}
          slotProps={{ htmlInput: { "aria-label": "Password" } }}
        />
        <Button
          type="submit"
          variant="contained"
          size="large"
          fullWidth
          disabled={loading || !email || !password}
        >
          {loading ? (
            <CircularProgress
              size={22}
              color="inherit"
              aria-label="Signing in"
            />
          ) : (
            "Sign in"
          )}
        </Button>
        <Button
          href="/forgot-password"
          size="small"
          sx={{ alignSelf: "flex-start" }}
        >
          Forgot password?
        </Button>
      </form>
    </AuthLayout>
  );
}
