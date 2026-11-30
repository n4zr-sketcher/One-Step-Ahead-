import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Alert, Button } from "@mui/material";
import {
  BookOpen,
  CalendarDays,
  NotebookPen,
  School,
  UserRoundSearch,
} from "lucide-react";
import { fetchDashboard } from "../app/store.js";
import { EmptyState, StatusChip } from "../components/Controls.jsx";
import {
  ChildSwitcher,
  classLabel,
  useSelectedChild,
} from "../components/ChildSwitcher.jsx";
import { SessionCard } from "./sessions/parts.jsx";
import { HomeworkCard } from "./homework/parts.jsx";
import { LoadingBlock } from "../components/Loading.jsx";

/** Latest published marks (drafts never reach this list). */
function RecentResults({ items = [], heading }) {
  if (!items.length) return null;
  return (
    <section className="panel" aria-labelledby="recent-results">
      <h2 id="recent-results">{heading}</h2>
      <ul className="roster-list">
        {items.map((r) => (
          <li key={r.id} className="roster-row">
            <div className="roster-name">
              <strong>{r.name}</strong>
              <span className="muted-line">{r.subjectName}</span>
            </div>
            <span className="result-figure">
              {r.absent
                ? "Absent"
                : r.score === null
                  ? "Not entered"
                  : r.score + " / " + r.maxMarks + " (" + r.percentage + "%)"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Unfinished homework, soonest first (today-first for young students). */
function HomeworkDue({ items = [], heading }) {
  return (
    <section className="panel" aria-labelledby="homework-due">
      <h2 id="homework-due">{heading}</h2>
      {items.length ? (
        <div className="session-stack">
          {items.map((hw) => (
            <HomeworkCard key={hw.id} hw={hw} />
          ))}
        </div>
      ) : (
        <EmptyState icon={NotebookPen}>Nothing to do right now.</EmptyState>
      )}
    </section>
  );
}

export { classLabel };

function SubjectList({ subjects, showTeacher = false }) {
  return (
    <ul className="subject-list">
      {subjects.map((s) => (
        <li key={s.code}>
          <span className="subject-code" aria-hidden="true">
            {s.code}
          </span>
          <div>
            <strong>{s.name}</strong>
            {showTeacher && (
              <span>
                {s.teacher
                  ? "Teacher: " + s.teacher
                  : "Teacher not assigned yet"}
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Stat({ label, value }) {
  return (
    <div className="stat-tile">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function NextClasses({ sessions = [], heading = "Next classes", showClass }) {
  return (
    <section className="panel" aria-labelledby="next-classes">
      <h2 id="next-classes">{heading}</h2>
      {sessions.length ? (
        <div className="session-stack">
          {sessions.map((s) => (
            <SessionCard
              key={s.id}
              session={s}
              showDate
              showClass={showClass}
            />
          ))}
        </div>
      ) : (
        <EmptyState icon={CalendarDays}>
          No upcoming classes are scheduled yet.
        </EmptyState>
      )}
    </section>
  );
}

function TeacherDashboard({ data }) {
  if (!data.classes.length)
    return (
      <section className="panel">
        <EmptyState icon={School} title="No classes assigned yet">
          Your class and subject assignments will appear here once the school
          adds them.
        </EmptyState>
      </section>
    );
  return (
    <>
      <NextClasses sessions={data.upcomingSessions} showClass />
      <section className="panel" aria-labelledby="teacher-classes">
        <h2 id="teacher-classes">My classes</h2>
        <div className="stat-row">
          <Stat label="Classes" value={data.totals.classes} />
          <Stat label="Subjects" value={data.totals.subjects} />
          <Stat label="Students" value={data.totals.students} />
        </div>
        {data.classes.map((c) => (
          <article key={c.id} className="class-card">
            <div className="section-line">
              <h3>{classLabel(c)}</h3>
              <StatusChip
                label={
                  c.studentCount +
                  (c.studentCount === 1 ? " student" : " students")
                }
              />
            </div>
            <p className="muted-line">Academic year {c.academicYear}</p>
            <SubjectList subjects={c.subjects} />
          </article>
        ))}
      </section>
    </>
  );
}

function LearnerPanel({ learner, heading }) {
  return (
    <section className="panel" aria-labelledby="learner-heading">
      <h2 id="learner-heading">{heading}</h2>
      <p className="muted-line">
        {classLabel(learner.schoolClass)} · Academic year{" "}
        {learner.schoolClass.academicYear}
      </p>
      <SubjectList subjects={learner.subjects} showTeacher />
    </section>
  );
}

function StudentDashboard({ data }) {
  if (!data.student)
    return (
      <section className="panel">
        <EmptyState icon={BookOpen} title="No class enrollment found">
          Your class will appear here once the school confirms your enrollment.
        </EmptyState>
      </section>
    );
  return (
    <>
      <HomeworkDue items={data.student.homeworkDue} heading="Homework to do" />
      <NextClasses sessions={data.student.upcomingSessions} />
      <RecentResults
        items={data.student.recentResults}
        heading="Latest results"
      />
      <LearnerPanel learner={data.student} heading="My subjects" />
    </>
  );
}

function ParentDashboard({ data }) {
  const child = useSelectedChild(data.children);
  if (!child)
    return (
      <section className="panel">
        <EmptyState icon={UserRoundSearch} title="No linked child yet">
          Contact the school to verify the link to your child's account.
        </EmptyState>
      </section>
    );
  return (
    <>
      <ChildSwitcher kids={data.children} />
      <HomeworkDue
        items={child.homeworkDue}
        heading={child.name + "'s homework to do"}
      />
      <NextClasses
        sessions={child.upcomingSessions}
        heading={child.name + "'s next classes"}
      />
      <RecentResults
        items={child.recentResults}
        heading={child.name + "'s latest results"}
      />
      <LearnerPanel learner={child} heading={child.name + "'s subjects"} />
    </>
  );
}

const views = {
  teacher: TeacherDashboard,
  student: StudentDashboard,
  parent: ParentDashboard,
};

export function Dashboard({ role }) {
  const dispatch = useDispatch();
  const { status, data } = useSelector((state) => state.dashboard);
  useEffect(() => {
    dispatch(fetchDashboard());
  }, [dispatch]);
  if (status === "failed")
    return (
      <Alert
        severity="error"
        action={
          <Button color="inherit" onClick={() => dispatch(fetchDashboard())}>
            Try again
          </Button>
        }
      >
        Your overview could not be loaded. Check your connection and try again.
      </Alert>
    );
  if (!data || data.role !== role)
    return (
      <LoadingBlock
        label="Loading your overview…"
        variant="cards"
        rows={3}
        panel
      />
    );
  const View = views[role];
  return <View data={data} />;
}
