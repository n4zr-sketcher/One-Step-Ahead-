import { Link } from "react-router-dom";
import {
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  MessagesSquare,
  NotebookPen,
  ShieldCheck,
} from "lucide-react";
import { SchoolBrand } from "./SchoolBrand.jsx";

const features = [
  { icon: CalendarDays, text: "Classes, sessions and the school calendar" },
  { icon: NotebookPen, text: "Homework with clear deadlines" },
  { icon: ChartNoAxesColumnIncreasing, text: "Attendance, marks and reports" },
  { icon: MessagesSquare, text: "Messages between school and home" },
];

/** Split-screen frame for sign in and password pages: a light brand panel
 *  (wide screens only) beside the form card. */
export function AuthLayout({ title, lead, children }) {
  return (
    <div className="auth-shell">
      <aside className="auth-aside" aria-label="About One Step Ahead">
        <Link to="/" aria-label="School workspace" className="self-start">
          <SchoolBrand />
        </Link>
        <div>
          <h2>Every class, task and result, one step ahead.</h2>
          <p>
            One place for teachers, students and parents to follow the school
            day.
          </p>
          <ul className="auth-features">
            {features.map(({ icon: Icon, text }) => (
              <li key={text}>
                <span>
                  <Icon size={18} aria-hidden="true" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="flex items-center gap-2 text-sm">
          <ShieldCheck size={16} aria-hidden="true" />
          Secure sign-in for your school account
        </p>
      </aside>
      <div className="auth-panel">
        <header className="auth-panel-head min-[961px]:invisible">
          <Link to="/" aria-label="School workspace" className="rounded-xl">
            <SchoolBrand className="[&_img]:w-32" />
          </Link>
        </header>
        <main className="auth-card">
          <h1>{title}</h1>
          {lead && <p className="auth-lead">{lead}</p>}
          <div>{children}</div>
        </main>
        <p className="auth-panel-foot">One Step Ahead · School workspace</p>
      </div>
    </div>
  );
}
