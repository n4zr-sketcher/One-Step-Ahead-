import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  FormGroup,
  IconButton,
  Radio,
  RadioGroup,
  TextField,
  Tooltip,
} from "@mui/material";
import { Copy, KeyRound, Search, UserPlus, Users } from "lucide-react";
import {
  ChoiceField,
  EmptyState,
  StatusChip,
} from "../components/Controls.jsx";
import { LoadingBlock } from "../components/Loading.jsx";
import { api } from "../services/api.js";

const roleLabels = {
  teacher: "Teacher",
  student: "Student",
  parent: "Parent",
  admin: "Admin",
};
const filterOptions = [
  { value: "", label: "Everyone" },
  { value: "teacher", label: "Teachers" },
  { value: "student", label: "Students" },
  { value: "parent", label: "Parents" },
  { value: "admin", label: "Admins" },
];
const lastSeen = (iso) =>
  iso
    ? "Last signed in " +
      new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(new Date(iso))
    : "Never signed in";
const errorText = (error, fallback) => {
  const code = error.response?.data?.error;
  if (code === "email_taken") return "Someone already has that email address.";
  if (code === "invalid_account")
    return error.response.data.message || fallback;
  if (code === "reset_delivery_unavailable")
    return "Email isn't set up on the server, so use a temporary password instead.";
  if (code === "invalid_input") return "Check the details and try again.";
  return fallback;
};

/** Shows a new password once, with a copy button. */
function PasswordReveal({ email, password }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <>
      <p>
        Give this password to <strong>{email}</strong> privately. It is shown
        only once.
      </p>
      <div className="password-reveal">
        <code aria-label="Temporary password">{password}</code>
        <Tooltip title={copied ? "Copied" : "Copy password"}>
          <IconButton onClick={copy} aria-label="Copy password">
            <Copy size={18} aria-hidden="true" />
          </IconButton>
        </Tooltip>
      </div>
      <span className="visually-hidden" aria-live="polite">
        {copied ? "Password copied" : ""}
      </span>
      <p className="muted-line" style={{ marginBottom: 0 }}>
        They can choose their own password later with “Forgot password” on the
        sign-in page.
      </p>
    </>
  );
}

const blank = {
  role: "student",
  name: "",
  email: "",
  className: "",
  subjectCodes: [],
  childEmails: [],
};

function AddPersonDialog({ open, options, onClose, onCreated }) {
  // A fresh form each time: the parent remounts this dialog (key) on open.
  const [form, setForm] = useState(() => ({
    ...blank,
    className: options?.classes[0]?.label ?? "",
  }));
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);
  const [created, setCreated] = useState(null);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const toggle = (key, value) =>
    setForm((f) => ({
      ...f,
      [key]: f[key].includes(value)
        ? f[key].filter((v) => v !== value)
        : [...f[key], value],
    }));
  const ready =
    form.name.trim() &&
    form.email.trim() &&
    (form.role === "parent"
      ? form.childEmails.length
      : form.className &&
        (form.role === "student" || form.subjectCodes.length));

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setProblem(null);
    const body = { role: form.role, name: form.name, email: form.email };
    if (form.role !== "parent") body.className = form.className;
    if (form.role === "teacher") body.subjectCodes = form.subjectCodes;
    if (form.role === "parent") body.childEmails = form.childEmails;
    try {
      const { data } = await api.post("/admin/accounts", body);
      setCreated(data);
      onCreated(data.account);
    } catch (error) {
      setProblem(errorText(error, "The account could not be created."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="add-person-title"
    >
      <DialogTitle id="add-person-title">
        {created ? "Account created" : "Add a person"}
      </DialogTitle>
      {created ? (
        <>
          <DialogContent>
            <Alert severity="success" sx={{ mb: 2 }}>
              {created.account.name} can now sign in as a{" "}
              {roleLabels[created.account.role].toLowerCase()}
              {created.account.links ? " (" + created.account.links + ")" : ""}.
            </Alert>
            <PasswordReveal
              email={created.account.email}
              password={created.temporaryPassword}
            />
          </DialogContent>
          <DialogActions>
            <Button variant="contained" onClick={onClose}>
              Done
            </Button>
          </DialogActions>
        </>
      ) : (
        <form onSubmit={submit} noValidate>
          <DialogContent className="admin-form">
            {problem && <Alert severity="error">{problem}</Alert>}
            <ChoiceField
              label="Role"
              value={form.role}
              onChange={set("role")}
              options={[
                { value: "student", label: "Student" },
                { value: "teacher", label: "Teacher" },
                { value: "parent", label: "Parent" },
              ]}
              fullWidth
            />
            <TextField
              label="Full name"
              value={form.name}
              onChange={(e) => set("name")(e.target.value)}
              size="small"
              required
              fullWidth
              slotProps={{ htmlInput: { maxLength: 80 } }}
            />
            <TextField
              label="Email"
              type="email"
              value={form.email}
              onChange={(e) => set("email")(e.target.value)}
              size="small"
              required
              fullWidth
              helperText="They sign in with this address."
            />
            {form.role !== "parent" && (
              <ChoiceField
                label="Class"
                value={form.className}
                onChange={set("className")}
                options={(options?.classes ?? []).map((c) => ({
                  value: c.label,
                  label: "Class " + c.label,
                }))}
                fullWidth
              />
            )}
            {form.role === "teacher" && (
              <fieldset className="admin-choices">
                <legend>Subjects they teach in this class</legend>
                <FormGroup row>
                  {(options?.subjects ?? []).map((s) => (
                    <FormControlLabel
                      key={s.code}
                      control={
                        <Checkbox
                          checked={form.subjectCodes.includes(s.code)}
                          onChange={() => toggle("subjectCodes", s.code)}
                        />
                      }
                      label={s.name}
                    />
                  ))}
                </FormGroup>
              </fieldset>
            )}
            {form.role === "parent" && (
              <fieldset className="admin-choices">
                <legend>Their children</legend>
                {(options?.students ?? []).length ? (
                  <FormGroup>
                    {options.students.map((s) => (
                      <FormControlLabel
                        key={s.email}
                        control={
                          <Checkbox
                            checked={form.childEmails.includes(s.email)}
                            onChange={() => toggle("childEmails", s.email)}
                          />
                        }
                        label={
                          s.name + (s.className ? " · " + s.className : "")
                        }
                      />
                    ))}
                  </FormGroup>
                ) : (
                  <p className="muted-line">Add the student first.</p>
                )}
              </fieldset>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={saving || !ready}
            >
              {saving ? (
                <CircularProgress
                  size={22}
                  color="inherit"
                  aria-label="Creating account"
                />
              ) : (
                "Create account"
              )}
            </Button>
          </DialogActions>
        </form>
      )}
    </Dialog>
  );
}

function ResetPasswordDialog({ person, onClose, notify }) {
  // Remounted (key) for each person, so it always starts fresh.
  const [mode, setMode] = useState("temporary");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);
  const [password, setPassword] = useState(null);
  async function submit() {
    setSaving(true);
    setProblem(null);
    try {
      const { data } = await api.post(
        "/admin/accounts/" + person.id + "/password",
        { mode },
      );
      if (mode === "email") {
        notify({ message: "Reset link sent to " + person.email + "." });
        onClose();
      } else setPassword(data.temporaryPassword);
    } catch (error) {
      setProblem(errorText(error, "The password could not be reset."));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog
      open={Boolean(person)}
      onClose={saving ? undefined : onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="reset-title"
    >
      <DialogTitle id="reset-title">
        {password ? "New password ready" : "Reset password"}
      </DialogTitle>
      <DialogContent>
        {person && password ? (
          <PasswordReveal email={person.email} password={password} />
        ) : (
          person && (
            <>
              {problem && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {problem}
                </Alert>
              )}
              <p style={{ marginTop: 0 }}>
                Help <strong>{person.name}</strong> ({person.email}) back into
                their account.
              </p>
              <RadioGroup
                value={mode}
                onChange={(e) => setMode(e.target.value)}
                aria-label="How to reset"
              >
                <FormControlLabel
                  value="temporary"
                  control={<Radio />}
                  label="Make a temporary password that I give them"
                />
                <FormControlLabel
                  value="email"
                  control={<Radio />}
                  label="Email them a link to choose a new password"
                />
              </RadioGroup>
              {mode === "temporary" && (
                <p className="muted-line">
                  Their old password stops working and they are signed out
                  everywhere.
                </p>
              )}
            </>
          )
        )}
      </DialogContent>
      <DialogActions>
        {password ? (
          <Button variant="contained" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button variant="contained" onClick={submit} disabled={saving}>
              {saving ? (
                <CircularProgress
                  size={22}
                  color="inherit"
                  aria-label="Resetting password"
                />
              ) : mode === "email" ? (
                "Send link"
              ) : (
                "Make password"
              )}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}

/** The admin's page: everyone who can sign in, add a person, reset a password. */
export function AdminAccounts({ notify }) {
  const [people, setPeople] = useState(null);
  const [options, setOptions] = useState(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [adding, setAdding] = useState(false);
  const [addKey, setAddKey] = useState(0);
  const [resetting, setResetting] = useState(null);

  const load = useCallback(async (query, filter) => {
    setFailed(false);
    try {
      const params = {};
      if (query.trim()) params.search = query.trim();
      if (filter) params.role = filter;
      const { data } = await api.get("/admin/accounts", { params });
      setPeople(data.accounts);
    } catch {
      setFailed(true);
    }
  }, []);
  const loadOptions = useCallback(async () => {
    try {
      const { data } = await api.get("/admin/options");
      setOptions(data.options);
    } catch {
      setOptions(null);
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => load(search, role), search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [search, role, load]);
  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  return (
    <>
      <section className="panel admin-toolbar" aria-label="Find people">
        <TextField
          label="Search by name or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          size="small"
          slotProps={{
            input: {
              startAdornment: (
                <Search
                  size={18}
                  aria-hidden="true"
                  style={{ marginRight: 8 }}
                />
              ),
            },
          }}
        />
        <ChoiceField
          label="Show"
          value={role}
          onChange={setRole}
          options={filterOptions}
        />
        <Button
          variant="contained"
          startIcon={<UserPlus size={18} aria-hidden="true" />}
          onClick={() => {
            setAddKey((k) => k + 1);
            setAdding(true);
          }}
          disabled={!options}
        >
          Add person
        </Button>
      </section>
      {failed ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" onClick={() => load(search, role)}>
              Try again
            </Button>
          }
        >
          People could not be loaded. Check your connection and try again.
        </Alert>
      ) : !people ? (
        <LoadingBlock label="Loading people…" variant="list" rows={4} panel />
      ) : !people.length ? (
        <section className="panel">
          <EmptyState icon={Users} title="No one found">
            {search || role
              ? "Try another name, email or filter."
              : "Add the first teacher, student or parent."}
          </EmptyState>
        </section>
      ) : (
        <ul className="admin-list" aria-label="People">
          {people.map((p) => (
            <li key={p.id} className="panel admin-person">
              <div className="admin-person-main">
                <strong>{p.name}</strong>
                <span className="muted-line">{p.email}</span>
                <span className="muted-line">
                  {[p.links, lastSeen(p.lastLoginAt)]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              <StatusChip label={roleLabels[p.role]} />
              {p.role !== "admin" && (
                <Button
                  size="small"
                  startIcon={<KeyRound size={16} aria-hidden="true" />}
                  onClick={() => setResetting(p)}
                  aria-label={"Reset password for " + p.name}
                >
                  Reset password
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <AddPersonDialog
        key={addKey}
        open={adding}
        options={options}
        onClose={() => setAdding(false)}
        onCreated={() => {
          load(search, role);
          loadOptions();
        }}
      />
      <ResetPasswordDialog
        key={resetting?.id ?? "none"}
        person={resetting}
        onClose={() => setResetting(null)}
        notify={notify}
      />
    </>
  );
}
