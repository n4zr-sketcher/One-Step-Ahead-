import { formatDay } from "../../utils/schoolDates.js";
import { marksText, percentText, resultText } from "./parts.jsx";

/** One subject's published assessments; also the chart's table view. */
export function SubjectTable({ subject }) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <caption className="visually-hidden">{subject.name} results</caption>
        <thead>
          <tr>
            <th scope="col">Assessment</th>
            <th scope="col">Date</th>
            <th scope="col">Marks</th>
            <th scope="col">Percentage</th>
            <th scope="col">Grade</th>
            <th scope="col">Result</th>
          </tr>
        </thead>
        <tbody>
          {subject.assessments.map((a) => (
            <tr key={a.id}>
              <th scope="row">
                {a.name}
                <span className="muted-line table-sub">{a.categoryLabel}</span>
              </th>
              <td>
                {formatDay(a.date, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </td>
              <td>{marksText(a)}</td>
              <td>{percentText(a.percentage)}</td>
              <td>{a.grade ?? "—"}</td>
              <td>{resultText(a.passed)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
