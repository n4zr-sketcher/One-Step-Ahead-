import { useEffect, useId, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material";
import { Printer } from "lucide-react";
import { api } from "../../services/api.js";
import { SchoolBrand } from "../../components/SchoolBrand.jsx";
import { classLabel } from "../../components/ChildSwitcher.jsx";
import { SubjectTable } from "./SubjectTable.jsx";
import { percentText, policyText, resultText } from "./parts.jsx";
import { LoadingBlock } from "../../components/Loading.jsx";

/**
 * Printable report card of published results. "Print or save as PDF" uses the
 * browser's print dialog; print styles show only this card.
 */
export function ReportCard({ studentId, onClose }) {
  const titleId = useId();
  const [report, setReport] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    document.body.classList.add("printing-report");
    api
      .get("/results/report", { params: studentId ? { studentId } : {} })
      .then(({ data }) => setReport(data.report))
      .catch(() => setFailed(true));
    return () => document.body.classList.remove("printing-report");
  }, [studentId]);
  return (
    <Dialog
      open
      onClose={onClose}
      aria-labelledby={titleId}
      fullWidth
      maxWidth="md"
    >
      <DialogTitle id={titleId} className="no-print">
        Report card
      </DialogTitle>
      <DialogContent>
        {failed && (
          <Alert severity="error">The report card could not be loaded.</Alert>
        )}
        {!report && !failed && (
          <LoadingBlock
            label="Preparing report card…"
            variant="table"
            rows={6}
          />
        )}
        {report?.student && (
          <article className="report-card">
            <header className="report-head">
              <SchoolBrand />
              <div>
                <h2>{report.student.name}</h2>
                <p>
                  {classLabel(report.student.schoolClass)} · Academic year{" "}
                  {report.student.schoolClass.academicYear}
                </p>
                <p className="muted-line">
                  Published results as of{" "}
                  {new Date(report.generatedAt).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </p>
              </div>
            </header>
            <table className="data-table report-summary">
              <caption className="visually-hidden">Summary by subject</caption>
              <thead>
                <tr>
                  <th scope="col">Subject</th>
                  <th scope="col">Marks</th>
                  <th scope="col">Percentage</th>
                  <th scope="col">Grade</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {report.subjects.map((s) => (
                  <tr key={s.code}>
                    <th scope="row">{s.name}</th>
                    <td>
                      {s.total.earned} / {s.total.maximum}
                    </td>
                    <td>{percentText(s.total.percentage)}</td>
                    <td>{s.total.grade ?? "—"}</td>
                    <td>{resultText(s.total.passed)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Overall</th>
                  <td>
                    {report.overall.earned} / {report.overall.maximum}
                  </td>
                  <td>{percentText(report.overall.percentage)}</td>
                  <td>{report.overall.grade ?? "—"}</td>
                  <td>{resultText(report.overall.passed)}</td>
                </tr>
              </tfoot>
            </table>
            {report.subjects.map((s) => (
              <section key={s.code} className="report-subject">
                <h3>{s.name}</h3>
                <SubjectTable subject={s} />
              </section>
            ))}
            <p className="muted-line report-note">
              {policyText(report.policy)}
            </p>
          </article>
        )}
      </DialogContent>
      <DialogActions className="no-print">
        <Button onClick={onClose}>Close</Button>
        <Button
          variant="contained"
          startIcon={<Printer size={18} aria-hidden="true" />}
          onClick={() => window.print()}
          disabled={!report?.student}
        >
          Print or save as PDF
        </Button>
      </DialogActions>
    </Dialog>
  );
}
