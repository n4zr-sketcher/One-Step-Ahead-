import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import { Badge, Button, Drawer, IconButton } from "@mui/material";
import { Bell, BookOpen, Ellipsis, LogOut, X } from "lucide-react";
import { SchoolBrand } from "../components/SchoolBrand.jsx";
import {
  ConfirmDialog,
  EmptyState,
  Feedback,
  StatusChip,
} from "../components/Controls.jsx";
import {
  accountRoles,
  inbox,
  previewPath,
  sectionsFor,
} from "../routes/catalogue.js";
import { Overview } from "../features/Overview.jsx";
import { Profile } from "../features/Profile.jsx";
import { Sessions } from "../features/Sessions.jsx";
import { Attendance } from "../features/Attendance.jsx";
import { Homework } from "../features/Homework.jsx";
import { Results } from "../features/Results.jsx";
import { Messages } from "../features/Messages.jsx";
import { Assistant } from "../features/Assistant.jsx";
import { AdminAccounts } from "../features/AdminAccounts.jsx";
import {
  Notifications,
  useBellRing,
  useUnreadCount,
} from "../features/Notifications.jsx";
import { logout as logoutAction } from "../app/store.js";

function SectionLink({ entry, to, compact = false, onClick }) {
  return (
    <NavLink
      to={to}
      onClick={onClick}
      aria-label={entry.label}
      className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}
    >
      <entry.icon size={21} aria-hidden="true" />
      <span>{compact ? entry.short || entry.label : entry.label}</span>
    </NavLink>
  );
}
export default function RoleWorkspace({
  role,
  section,
  authenticated = false,
}) {
  const dispatch = useDispatch();
  const [more, setMore] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const main = useRef(null);
  const sections = sectionsFor(role);
  const admin = role === "admin";
  // Admins have no notifications (they never see school records).
  const unread = useUnreadCount(authenticated && !admin);
  const bell = useBellRing(unread);
  const entry =
    section === inbox.id ? inbox : sections.find((item) => item.id === section);
  const RoleIcon = accountRoles[role].icon;
  const linkTo = (id) =>
    authenticated ? "/workspace/" + id : previewPath(role, id);
  useEffect(() => {
    document.title = (entry?.label || "Page unavailable") + " | One Step Ahead";
    main.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [pathname, entry?.label]);
  const logoutButton = (
    <button
      type="button"
      className="nav-item"
      onClick={() => {
        setMore(false);
        setConfirm(true);
      }}
    >
      <LogOut size={21} aria-hidden="true" />
      Logout
    </button>
  );
  const closeMore = () => setMore(false);
  async function handleLogout() {
    if (authenticated) {
      await dispatch(logoutAction());
      navigate("/login");
    } else {
      navigate("/");
    }
  }
  return (
    <div className="school-shell">
      <a className="skip-link" href="#school-content">
        Skip to content
      </a>
      <aside className="sidebar">
        <Link
          to={authenticated ? "/" : "/"}
          className="brand-link"
          aria-label={
            authenticated ? "School workspace" : "Choose a workspace preview"
          }
        >
          <SchoolBrand />
        </Link>
        <nav aria-label="Workspace navigation">
          {sections
            .filter((s) => s.id !== "profile")
            .map((s) => (
              <SectionLink key={s.id} entry={s} to={linkTo(s.id)} />
            ))}
        </nav>
        <div className="sidebar-foot">
          <SectionLink entry={sections.at(-1)} to={linkTo("profile")} />
          {logoutButton}
        </div>
      </aside>
      <div className="shell-body">
        <header className="topbar">
          <div className="role-name">
            <Link
              className="mobile-brand"
              to="/"
              aria-label={
                authenticated
                  ? "School workspace"
                  : "Choose a workspace preview"
              }
            >
              <SchoolBrand />
            </Link>
            <RoleIcon aria-hidden="true" />
            {accountRoles[role].label} workspace
          </div>
          <div className="topbar-end">
            {!authenticated && (
              <>
                <StatusChip label="Layout preview" />
                <Button
                  component={Link}
                  to="/login"
                  size="small"
                  variant="contained"
                >
                  Sign in
                </Button>
              </>
            )}
            {!admin && (
              <>
                <IconButton
                  component={Link}
                  to={linkTo("notifications")}
                  aria-label={
                    unread
                      ? "Notifications, " +
                        (unread > 99 ? "99+" : unread) +
                        " unread"
                      : "Notifications"
                  }
                  aria-current={
                    section === "notifications" ? "page" : undefined
                  }
                >
                  <span
                    key={bell.ring}
                    className={"bell-icon" + (bell.ring ? " ring" : "")}
                  >
                    {unread ? (
                      // The visible count is part of the label ("…, 3 unread").
                      <Badge
                        badgeContent={unread}
                        max={99}
                        overlap="circular"
                        sx={{
                          "& .MuiBadge-badge": {
                            bgcolor: "#b42318",
                            color: "#ffffff",
                            fontWeight: 700,
                          },
                        }}
                      >
                        <Bell size={21} />
                      </Badge>
                    ) : (
                      <Bell size={21} />
                    )}
                  </span>
                </IconButton>
                <span className="visually-hidden" aria-live="polite">
                  {bell.message}
                </span>
              </>
            )}
          </div>
        </header>
        <main
          id="school-content"
          tabIndex={-1}
          ref={main}
          className="page-content"
        >
          <div key={section} className="page-enter">
            <h1>{entry?.label || "Page unavailable"}</h1>
            {section === "overview" && admin && authenticated ? (
              <AdminAccounts notify={setNotice} />
            ) : section === "overview" ? (
              <Overview
                role={role}
                sections={sections}
                linkTo={linkTo}
                authenticated={authenticated}
              />
            ) : section === "sessions" && authenticated ? (
              <Sessions role={role} notify={setNotice} />
            ) : section === "results" && authenticated ? (
              <Results role={role} notify={setNotice} />
            ) : section === "homework" && authenticated ? (
              <Homework role={role} notify={setNotice} />
            ) : section === "attendance" && authenticated ? (
              <Attendance role={role} notify={setNotice} />
            ) : section === "notifications" && authenticated ? (
              <Notifications notify={setNotice} />
            ) : section === "assistant" &&
              authenticated &&
              role !== "parent" ? (
              <Assistant role={role} />
            ) : section === "messages" && authenticated ? (
              <Messages role={role} notify={setNotice} />
            ) : section === "profile" ? (
              <Profile notify={setNotice} authenticated={authenticated} />
            ) : entry ? (
              <section className="panel">
                <EmptyState
                  icon={entry.icon}
                  title={
                    section === "notifications"
                      ? "Notification inbox"
                      : undefined
                  }
                >
                  {entry.empty}
                </EmptyState>
              </section>
            ) : (
              <section className="panel">
                <EmptyState icon={BookOpen} title="Choose another page">
                  Use the workspace menu to find a page in this layout.
                </EmptyState>
                <Button component={Link} to={linkTo("overview")}>
                  Return to overview
                </Button>
              </section>
            )}
          </div>
        </main>
      </div>
      <nav aria-label="Mobile navigation" className="bottom-nav">
        {sections.slice(0, 3).map((s) => (
          <SectionLink compact key={s.id} entry={s} to={linkTo(s.id)} />
        ))}
        <button
          className={
            "nav-item" +
            (sections.slice(3).some((s) => s.id === section) ? " active" : "")
          }
          aria-haspopup="dialog"
          aria-expanded={more}
          onClick={() => setMore(true)}
        >
          <Ellipsis aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
      <Drawer
        anchor="bottom"
        open={more}
        onClose={closeMore}
        slotProps={{
          paper: {
            className: "more-drawer",
            role: "dialog",
            "aria-modal": true,
            "aria-labelledby": "more-heading",
          },
        }}
      >
        <div className="section-line">
          <h2 id="more-heading">More</h2>
          <IconButton aria-label="Close menu" onClick={closeMore}>
            <X />
          </IconButton>
        </div>
        <nav aria-label="More destinations">
          {sections.slice(3).map((s) => (
            <SectionLink
              key={s.id}
              entry={s}
              to={linkTo(s.id)}
              onClick={closeMore}
            />
          ))}
          {logoutButton}
        </nav>
      </Drawer>
      <ConfirmDialog
        open={confirm}
        title={authenticated ? "Sign out?" : "Leave this preview?"}
        detail={
          authenticated
            ? "You'll be signed out and returned to the login page."
            : "You'll return to the workspace chooser."
        }
        action={authenticated ? "Sign out" : "Leave preview"}
        onCancel={() => setConfirm(false)}
        onConfirm={handleLogout}
      />
      <Feedback notice={notice} onClose={() => setNotice(null)} />
    </div>
  );
}
