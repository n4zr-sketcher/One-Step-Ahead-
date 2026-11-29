import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { Button } from "@mui/material";
import {
  ChevronRight,
  LogIn,
  CircleCheck,
  CircleAlert,
  RefreshCw,
} from "lucide-react";
import { checkConnection } from "../app/store.js";
import { previewPath, roles } from "../routes/catalogue.js";
import { DayStamp, schoolDay } from "./Calendar.jsx";
import { SchoolBrand } from "./SchoolBrand.jsx";

const messages = {
  idle: "Checking the connection…",
  checking: "Checking the connection…",
  ready: "Connected to the school database.",
  unavailable:
    "The school workspace is unavailable. Check your connection and try again.",
};
export function Workspace() {
  const dispatch = useDispatch();
  const status = useSelector((state) => state.connection);
  useEffect(() => {
    dispatch(checkConnection());
  }, [dispatch]);
  const StatusIcon =
    status === "ready"
      ? CircleCheck
      : status === "unavailable"
        ? CircleAlert
        : RefreshCw;
  return (
    <div className="welcome">
      <header className="welcome-header">
        <SchoolBrand />
      </header>
      <main className="welcome-main">
        <section className="planner-cover welcome-cover">
          <div>
            <h1>School workspace</h1>
            <p>
              Sign in to see your classes, homework, attendance, results and
              messages.
            </p>
            <Button
              component={Link}
              to="/login"
              variant="contained"
              size="large"
              className="welcome-signin"
              startIcon={<LogIn aria-hidden="true" />}
            >
              Sign in
            </Button>
          </div>
          <DayStamp date={schoolDay()} />
        </section>
        <section className="choose-section" aria-labelledby="choose-title">
          <h2 id="choose-title">Layout previews</h2>
          <p className="muted-line" style={{ marginBottom: 16 }}>
            Sample screens with no school data, to see how each role's workspace
            looks. To use the app, sign in.
          </p>
          <div className="role-grid">
            {Object.entries(roles).map(([key, role]) => (
              <Link
                className={"role-card role-" + key}
                key={key}
                to={previewPath(key)}
              >
                <span className="tile-icon">
                  <role.icon aria-hidden="true" />
                </span>
                <h3>{role.label}</h3>
                <p>{role.description}</p>
                <ChevronRight className="card-chevron" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
        <div className="connection-strip">
          <div role="status">
            <StatusIcon aria-hidden="true" />
            <span>{messages[status]}</span>
          </div>
          <Button
            disabled={status === "checking" || status === "idle"}
            onClick={() => dispatch(checkConnection())}
          >
            Check connection
          </Button>
        </div>
      </main>
    </div>
  );
}
