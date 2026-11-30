import {
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  Mail,
  NotebookPen,
  Presentation,
  ShieldCheck,
  UserCog,
  Sparkles,
  UserRound,
  Users,
  Bell,
} from "lucide-react";

export const roles = {
  teacher: {
    label: "Teacher",
    icon: Presentation,
    description: "Plan lessons, set homework and share results.",
    shortcuts: ["sessions", "homework", "attendance"],
  },
  student: {
    label: "Student",
    icon: GraduationCap,
    description: "Find classes, follow deadlines and review marks.",
    shortcuts: ["homework", "sessions", "results"],
  },
  parent: {
    label: "Parent",
    icon: Users,
    description: "Follow your child’s schoolwork and teacher updates.",
    shortcuts: ["homework", "results", "messages"],
  },
};
// Every role that can sign in. The admin has no layout preview.
export const accountRoles = {
  ...roles,
  admin: {
    label: "Admin",
    icon: ShieldCheck,
    description: "Add people and help them back into their accounts.",
    shortcuts: [],
  },
};
const adminSections = [
  { id: "overview", label: "Accounts", icon: UserCog, short: "Accounts" },
  { id: "profile", label: "My Profile", icon: UserRound },
];
const sections = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  {
    id: "sessions",
    label: "Classes & Sessions",
    icon: CalendarDays,
    short: "Classes",
    detail: "Scheduled classes and upcoming lessons",
    empty: "Session dates, times and topics will appear here.",
  },
  {
    id: "homework",
    label: "Homework",
    icon: NotebookPen,
    short: "Homework",
    detail: "Assignments and due dates",
    empty: "Assignments and individual progress will appear here.",
  },
  {
    id: "attendance",
    label: "Attendance",
    icon: ClipboardCheck,
    detail: "Daily and session attendance",
    empty: "Attendance records and monthly summaries will appear here.",
  },
  {
    id: "results",
    label: "Marks & Results",
    icon: ChartNoAxesColumnIncreasing,
    detail: "Assessments and published marks",
    empty: "Assessment results will appear here when published.",
  },
  {
    id: "messages",
    label: "Messages",
    icon: Mail,
    detail: "Updates from teachers",
    empty: "School messages will appear here.",
  },
  {
    id: "assistant",
    label: "AI Assistant",
    icon: Sparkles,
    empty:
      "Assistant tools will be available after school sign-in is connected.",
  },
  { id: "profile", label: "My Profile", icon: UserRound },
];
export const inbox = {
  id: "notifications",
  label: "Notifications",
  icon: Bell,
  empty: "Updates about classes, homework and results will appear here.",
};
export function sectionsFor(role) {
  if (role === "admin") return adminSections;
  return sections
    .filter((item) => role !== "parent" || item.id !== "assistant")
    .map((item) =>
      item.id === "homework" && role !== "teacher"
        ? {
            ...item,
            label: role === "student" ? "My Homework" : "Child's Homework",
          }
        : item,
    );
}
export function previewPath(role, section = "overview") {
  return "/preview/" + role + "/" + section;
}
