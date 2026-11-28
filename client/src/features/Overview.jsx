import { Link } from "react-router-dom";
import { ChevronRight, CalendarDays } from "lucide-react";
import { Calendar, DayStamp, schoolDay } from "../components/Calendar.jsx";
import { roles, previewPath } from "../routes/catalogue.js";
import { Dashboard } from "./Dashboard.jsx";

const overviews = {
  teacher: {
    title: "Teaching planner",
    description: "Plan your classes and keep teaching tasks together.",
    links: "Quick actions",
  },
  student: {
    title: "Today's planner",
    description: "Find your classes, homework and latest results.",
    links: "My schoolwork",
  },
  parent: {
    title: "Family planner",
    description:
      "Find schoolwork, results and teacher updates for your linked child.",
    links: "Child's schoolwork",
  },
};
export function Overview({ role, sections, linkTo, authenticated = false }) {
  const today = schoolDay();
  const copy = overviews[role];
  const resolvePath = linkTo || ((id) => previewPath(role, id));
  return (
    <>
      <div className="planner-cover">
        <div>
          <h2>{copy.title}</h2>
          <p>{copy.description}</p>
          <Link className="cover-link" to={resolvePath("sessions")}>
            <CalendarDays size={18} aria-hidden="true" />
            View classes
          </Link>
        </div>
        <DayStamp date={today} />
      </div>
      {authenticated && (
        <div className="dashboard-stack">
          <Dashboard role={role} />
        </div>
      )}
      <div className="overview-grid">
        <section className="panel shortcuts">
          <h2>{copy.links}</h2>
          {roles[role].shortcuts.map((id) => {
            const entry = sections.find((item) => item.id === id);
            return (
              <Link key={id} className="shortcut" to={resolvePath(id)}>
                <span className={"tile-icon tone-" + id}>
                  <entry.icon aria-hidden="true" />
                </span>
                <div>
                  <strong>{entry.label}</strong>
                  <span>{entry.detail}</span>
                </div>
                <ChevronRight className="row-chevron" aria-hidden="true" />
              </Link>
            );
          })}
        </section>
        <Calendar today={today} />
      </div>
    </>
  );
}
