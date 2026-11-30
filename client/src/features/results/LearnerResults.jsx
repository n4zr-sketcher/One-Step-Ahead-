import { useCallback, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Alert, Button } from "@mui/material";
import {
  ChartNoAxesColumnIncreasing,
  Printer,
  UserRoundSearch,
} from "lucide-react";
import { fetchDashboard } from "../../app/store.js";
import { EmptyState } from "../../components/Controls.jsx";
import {
  ChildSwitcher,
  useSelectedChild,
} from "../../components/ChildSwitcher.jsx";
import { api } from "../../services/api.js";
import { Stat } from "../attendance/parts.jsx";
import { TrendChart } from "./TrendChart.jsx";
import { ReportCard } from "./ReportCard.jsx";
import { percentText, policyText, resultText } from "./parts.jsx";
import { SubjectTable } from "./SubjectTable.jsx";
import { LoadingBlock } from "../../components/Loading.jsx";

export function LearnerResults({ role }) {
  const dispatch = useDispatch();
  const dash = useSelector((state) => state.dashboard);
  const data = dash.data?.role === role ? dash.data : null;
  const kids = role === "parent" ? data?.children || [] : [];
  const child = useSelectedChild(kids);
  const [results, setResults] = useState(null);
  const [failed, setFailed] = useState(false);
  const [report, setReport] = useState(false);
  const studentId = role === "parent" ? child?.id : undefined;
  const ready = role !== "parent" || Boolean(child);

  useEffect(() => {
    if (dash.status === "idle") dispatch(fetchDashboard());
  }, [dispatch, dash.status]);
  const load = useCallback(async () => {
    setFailed(false);
    setResults(null);
    try {
      const { data: body } = await api.get("/results", {
        params: studentId ? { studentId } : {},
      });
      setResults(body.results);
    } catch {
      setFailed(true);
    }
  }, [studentId]);
  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  if (role === "parent" && data && !kids.length)
    return (
      <section className="panel">
        <EmptyState icon={UserRoundSearch} title="No linked child yet">
          Contact the school to verify the link to your child's account.
        </EmptyState>
      </section>
    );

  return (
    <div className="sessions-page">
      {role === "parent" && <ChildSwitcher kids={kids} />}
      {failed ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" onClick={load}>
              Try again
            </Button>
          }
        >
          Results could not be loaded. Check your connection and try again.
        </Alert>
      ) : !results ? (
        <LoadingBlock label="Loading results…" variant="cards" rows={3} panel />
      ) : !results.subjects?.length ? (
        <section className="panel">
          <EmptyState icon={ChartNoAxesColumnIncreasing} title="No results yet">
            Marks appear here once a teacher publishes them.
          </EmptyState>
        </section>
      ) : (
        <>
          <section className="panel results-overview" aria-labelledby="overall">
            <div className="sessions-toolbar">
              <h2 id="overall">
                {role === "parent" && child
                  ? child.name + "'s results"
                  : "My results"}
              </h2>
              <Button
                startIcon={<Printer size={18} aria-hidden="true" />}
                onClick={() => setReport(true)}
              >
                Report card
              </Button>
            </div>
            <div className="stat-row">
              <Stat
                label="Overall"
                value={percentText(results.overall.percentage)}
              />
              <Stat label="Grade" value={results.overall.grade ?? "—"} />
              <Stat
                label="Marks"
                value={results.overall.earned + " / " + results.overall.maximum}
              />
            </div>
            <p>
              <strong>Result: {resultText(results.overall.passed)}</strong>
              {results.overall.passed &&
                !results.overall.allSubjectsPassed &&
                " overall, but at least one subject is below the pass mark."}
            </p>
            <p className="muted-line">{policyText(results.policy)}</p>
          </section>
          {results.trend.length > 0 && (
            <section className="panel" aria-labelledby="trend-heading">
              <h2 id="trend-heading">Results over time</h2>
              <p className="muted-line">
                Each point is one published assessment&apos;s percentage.
              </p>
              <TrendChart
                points={results.trend}
                passPercent={results.policy.passPercent}
              />
            </section>
          )}
          {results.subjects.map((s) => (
            <section
              key={s.code}
              className="panel"
              aria-labelledby={"subject-" + s.code}
            >
              <h2 id={"subject-" + s.code} className="subject-heading">
                {s.name}
                <span className="muted-line">
                  {percentText(s.total.percentage)}
                  {s.total.grade && " · Grade " + s.total.grade}
                  {" · " + resultText(s.total.passed)}
                </span>
              </h2>
              <SubjectTable subject={s} />
            </section>
          ))}
        </>
      )}
      {report && (
        <ReportCard studentId={studentId} onClose={() => setReport(false)} />
      )}
    </div>
  );
}
