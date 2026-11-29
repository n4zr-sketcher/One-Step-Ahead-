// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Provider } from "react-redux";
import { createStore } from "../src/app/store.js";
import { api } from "../src/services/api.js";
import { MarksSheet } from "../src/features/results/MarksSheet.jsx";
import { LearnerResults } from "../src/features/results/LearnerResults.jsx";
import { TrendChart } from "../src/features/results/TrendChart.jsx";
import { policyText } from "../src/features/results/parts.jsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const classA = { id: "cA", grade: "8", section: "A", academicYear: "2026–27" };
const sheet = (over = {}) => ({
  id: "a1",
  schoolClass: classA,
  subjectCode: "MAT",
  subjectName: "Mathematics",
  category: "unit_test",
  categoryLabel: "Unit test",
  name: "Unit test 1",
  date: "2026-11-20",
  maxMarks: 50,
  passMarks: 20,
  version: 1,
  status: "draft",
  unpublishedChanges: true,
  published: null,
  students: [
    { id: "s1", name: "Anu Shah", score: null, absent: false, entered: false },
    { id: "s2", name: "Dev Roy", score: null, absent: false, entered: false },
  ],
  summary: {
    students: 2,
    entered: 0,
    absent: 0,
    average: null,
    highest: null,
    passed: 0,
  },
  ...over,
});
const scale = [
  { label: "A", min: 80 },
  { label: "B", min: 60 },
  { label: "C", min: 0 },
];

test("policy text explains weighting, pass mark, absence and grades", () => {
  expect(
    policyText({ passPercent: 33, absent: "exclude", gradeScale: scale }),
  ).toBe(
    "Overall and subject results = total marks ÷ total maximum marks, so longer papers count for more. Pass mark: 33%. Assessments marked Absent aren't counted. Grades: A from 80%, B from 60%, C from 0%.",
  );
});

test("teacher enters marks within bounds, saves a draft, then publishes", async () => {
  const saved = sheet({
    version: 2,
    students: [
      { id: "s1", name: "Anu Shah", score: 45, absent: false, entered: true },
      { id: "s2", name: "Dev Roy", score: null, absent: true, entered: true },
    ],
    summary: {
      students: 2,
      entered: 2,
      absent: 1,
      average: 45,
      highest: 45,
      passed: 1,
    },
  });
  vi.spyOn(api, "get").mockResolvedValue({ data: { assessment: sheet() } });
  const put = vi
    .spyOn(api, "put")
    .mockResolvedValue({ data: { assessment: saved } });
  const post = vi.spyOn(api, "post").mockResolvedValue({
    data: {
      assessment: {
        ...saved,
        version: 3,
        status: "published",
        unpublishedChanges: false,
      },
    },
  });
  const notify = vi.fn();
  render(
    <MarksSheet
      id="a1"
      onClose={() => {}}
      onEdit={() => {}}
      onChanged={() => {}}
      notify={notify}
    />,
  );
  const anu = await screen.findByLabelText("Marks for Anu Shah");
  fireEvent.change(anu, { target: { value: "51" } });
  expect(screen.getByText("Above 50.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save marks" }).disabled).toBe(
    true,
  );
  fireEvent.change(anu, { target: { value: "45" } });
  fireEvent.click(screen.getByLabelText("Absent: Dev Roy"));
  expect(screen.getByLabelText("Marks for Dev Roy").disabled).toBe(true);
  // Unsaved marks can't be published.
  expect(screen.getByRole("button", { name: "Publish results" }).disabled).toBe(
    true,
  );
  fireEvent.click(screen.getByRole("button", { name: "Save marks" }));
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith("/assessments/a1/marks", {
      version: 1,
      entries: [
        { studentId: "s1", score: 45, absent: false },
        { studentId: "s2", score: null, absent: true },
      ],
    }),
  );
  await screen.findByText(/Entered 2 of 2 · Absent 1 · Average 45/);
  fireEvent.click(screen.getByRole("button", { name: "Publish results" }));
  const confirm = await screen.findByRole("dialog", {
    name: "Publish results?",
  });
  fireEvent.click(within(confirm).getByRole("button", { name: "Publish" }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/assessments/a1/publish", {
      version: 2,
    }),
  );
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith({ message: "Results published." }),
  );
});

test("published with corrections warns that families see the old marks", async () => {
  vi.spyOn(api, "get").mockResolvedValue({
    data: {
      assessment: sheet({
        status: "published",
        unpublishedChanges: true,
        published: { version: 1, at: "2026-11-21T00:00:00Z" },
      }),
    },
  });
  render(
    <MarksSheet
      id="a1"
      onClose={() => {}}
      onEdit={() => {}}
      onChanged={() => {}}
      notify={() => {}}
    />,
  );
  await screen.findByText(/still see the last published marks/);
  expect(screen.getByText("Changes not published")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Publish corrections" }),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Delete draft" })).toBeNull();
});

const results = {
  student: { id: "kid1", name: "Anu Shah", schoolClass: classA },
  policy: { passPercent: 33, absent: "exclude", gradeScale: scale },
  subjects: [
    {
      code: "MAT",
      name: "Mathematics",
      total: {
        earned: 40,
        maximum: 50,
        percentage: 80,
        grade: "A",
        passed: true,
      },
      assessments: [
        {
          id: "a1",
          name: "Unit test 1",
          categoryLabel: "Unit test",
          date: "2026-11-20",
          maxMarks: 50,
          status: "scored",
          score: 40,
          percentage: 80,
          grade: "A",
          passed: true,
        },
        {
          id: "a2",
          name: "Quiz",
          categoryLabel: "Class test",
          date: "2026-11-22",
          maxMarks: 10,
          status: "absent",
          score: null,
          percentage: null,
          grade: null,
          passed: null,
        },
      ],
    },
  ],
  overall: {
    earned: 40,
    maximum: 50,
    percentage: 80,
    grade: "A",
    passed: true,
    allSubjectsPassed: true,
  },
  trend: [
    {
      id: "a1",
      date: "2026-11-20",
      name: "Unit test 1",
      subjectCode: "MAT",
      percentage: 80,
    },
  ],
};

function renderLearner(role, dashboard, body = results) {
  const get = vi.spyOn(api, "get").mockImplementation((url) =>
    Promise.resolve({
      data:
        url === "/dashboard"
          ? { dashboard }
          : url === "/results/report"
            ? { report: { ...body, generatedAt: "2026-11-29T10:00:00Z" } }
            : { results: body },
    }),
  );
  render(
    <Provider store={createStore()}>
      <LearnerResults role={role} />
    </Provider>,
  );
  return get;
}

test("student sees published results, the trend and a printable report card", async () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  renderLearner("student", { role: "student", student: null });
  await screen.findByText("Result: Passed");
  expect(screen.getAllByText("80%").length).toBeGreaterThan(0);
  expect(screen.getByRole("cell", { name: "40 / 50" })).toBeTruthy();
  expect(screen.getByRole("cell", { name: "Absent" })).toBeTruthy();
  expect(screen.getByRole("img", { name: "Results over time" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Report card" }));
  const dialog = await screen.findByRole("dialog", { name: "Report card" });
  await within(dialog).findByRole("heading", { name: "Anu Shah" });
  expect(document.body.classList.contains("printing-report")).toBe(true);
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Print or save as PDF" }),
  );
  expect(print).toHaveBeenCalled();
});

test("parent requests the selected child; no results shows guidance", async () => {
  const get = renderLearner(
    "parent",
    {
      role: "parent",
      children: [
        { id: "kid1", name: "Anu Shah", schoolClass: classA, subjects: [] },
      ],
    },
    { ...results, subjects: [], trend: [] },
  );
  await screen.findByText("No results yet");
  expect(get).toHaveBeenCalledWith("/results", {
    params: { studentId: "kid1" },
  });
});

test("trend chart can be read with the keyboard", async () => {
  render(
    <TrendChart
      passPercent={33}
      points={[
        {
          id: "a1",
          date: "2026-11-20",
          name: "Unit test 1",
          subjectCode: "MAT",
          percentage: 80,
        },
        {
          id: "a2",
          date: "2026-11-25",
          name: "Term exam",
          subjectCode: "SCI",
          percentage: 30,
        },
      ]}
    />,
  );
  const chart = screen.getByRole("img", { name: "Results over time" });
  expect(screen.getByText(/2 published assessments/)).toBeTruthy();
  fireEvent.keyDown(chart, { key: "ArrowRight" });
  expect(screen.getByText(/Unit test 1, MAT, 20 Nov: 80%/)).toBeTruthy();
  fireEvent.keyDown(chart, { key: "End" });
  expect(screen.getByText(/Term exam, SCI, 25 Nov: 30%/)).toBeTruthy();
});
