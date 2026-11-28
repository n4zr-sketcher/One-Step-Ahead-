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
import { Register } from "../src/features/attendance/Register.jsx";
import { LearnerAttendance } from "../src/features/attendance/LearnerAttendance.jsx";
import {
  currentPeriod,
  formulaText,
  periodRange,
} from "../src/features/attendance/parts.jsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const classA = { id: "cA", grade: "8", section: "A", academicYear: "2026–27" };
const roster = (over = {}) => ({
  kind: "daily",
  date: "2026-11-27",
  schoolClass: classA,
  holiday: null,
  editable: true,
  students: [
    { id: "s1", name: "Anu Shah", status: null, version: 0 },
    { id: "s2", name: "Dev Roy", status: "absent", version: 1 },
  ],
  ...over,
});
const policy = {
  lateCountsAsPresent: true,
  leave: "exclude",
  lowThreshold: 75,
  lowMinDays: 5,
};

test("periods and the formula sentence", () => {
  expect(periodRange({ year: 2027, month: "1" })).toEqual({
    from: "2027-02-01",
    to: "2027-02-28",
  });
  expect(periodRange({ year: 2026, month: "all" })).toEqual({
    from: "2026-01-01",
    to: "2026-12-31",
  });
  expect(currentPeriod().year).toBeGreaterThan(2000);
  expect(formulaText(policy)).toBe(
    "Attendance = (Present + Late) ÷ (Present + Late + Absent). Leave days aren't counted. Holidays and days without a mark aren't counted.",
  );
  expect(
    formulaText({ ...policy, lateCountsAsPresent: false, leave: "absent" }),
  ).toMatch(
    /^Attendance = \(Present\) ÷ \(Present \+ Late \+ Absent \+ Leave\)/,
  );
});

function renderRegister(data = roster()) {
  vi.spyOn(api, "get").mockResolvedValue({ data: { roster: data } });
  const notify = vi.fn();
  render(
    <Register query={{ classId: "cA", date: "2026-11-27" }} notify={notify} />,
  );
  return notify;
}

test("bulk present, then save only the changes with versions", async () => {
  const put = vi.spyOn(api, "put").mockResolvedValue({
    data: {
      roster: roster({
        students: [
          { id: "s1", name: "Anu Shah", status: "present", version: 1 },
          { id: "s2", name: "Dev Roy", status: "absent", version: 1 },
        ],
      }),
    },
  });
  const notify = renderRegister();
  await screen.findByText("Anu Shah");
  expect(screen.getByText(/1 of 2 marked/)).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Mark everyone present" }),
  );
  expect(screen.getByText(/2 of 2 marked · Present 2/)).toBeTruthy();
  // Dev was saved as absent: changing him is a correction, so a reason box appears.
  expect(
    screen.getByLabelText("Reason for correction (optional)"),
  ).toBeTruthy();
  // Put Dev back to absent so only Anu is new.
  const dev = screen.getByRole("group", { name: "Attendance for Dev Roy" });
  fireEvent.click(within(dev).getByRole("button", { name: "Absent" }));
  expect(
    screen.queryByLabelText("Reason for correction (optional)"),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Save attendance" }));
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith("/attendance/roster", {
      classId: "cA",
      date: "2026-11-27",
      entries: [{ studentId: "s1", status: "present", version: 0 }],
    }),
  );
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith({ message: "Attendance saved." }),
  );
  expect(screen.getByText("All saved")).toBeTruthy();
});

test("corrections send a reason; conflicts offer a reload", async () => {
  const put = vi.spyOn(api, "put").mockRejectedValue({
    response: { status: 409, data: { error: "attendance_conflict" } },
  });
  renderRegister();
  await screen.findByText("Dev Roy");
  const dev = screen.getByRole("group", { name: "Attendance for Dev Roy" });
  fireEvent.click(within(dev).getByRole("button", { name: "Late" }));
  expect(screen.getByText("Changed from Absent")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Reason for correction (optional)"), {
    target: { value: "Arrived after roll call" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save attendance" }));
  await screen.findByText(/Someone else updated this register/);
  expect(put.mock.calls[0][1]).toEqual({
    classId: "cA",
    date: "2026-11-27",
    entries: [{ studentId: "s2", status: "late", version: 1 }],
    reason: "Arrived after roll call",
  });
  expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
});

test("holidays are read-only", async () => {
  renderRegister(
    roster({ holiday: "Pongal", editable: false, closedReason: "holiday" }),
  );
  await screen.findByText(/Pongal is a school holiday/);
  expect(screen.queryByRole("button", { name: "Save attendance" })).toBeNull();
  expect(
    screen.queryByRole("button", { name: "Mark everyone present" }),
  ).toBeNull();
  const anu = screen.getByRole("group", { name: "Attendance for Anu Shah" });
  expect(within(anu).getByRole("button", { name: "Present" }).disabled).toBe(
    true,
  );
});

const summary = (over = {}) => ({
  student: { id: "kid1", name: "Anu Shah", schoolClass: classA },
  policy,
  days: [{ date: periodRange(currentPeriod()).from, status: "present" }],
  holidays: [],
  daily: {
    present: 3,
    late: 1,
    absent: 2,
    leave: 1,
    marked: 7,
    attended: 4,
    counted: 6,
    percentage: 66.7,
    low: true,
  },
  sessions: [
    {
      code: "MAT",
      name: "Mathematics",
      present: 2,
      late: 0,
      absent: 0,
      leave: 0,
      percentage: 100,
    },
  ],
  ...over,
});

function renderLearner(role, dashboard) {
  const get = vi.spyOn(api, "get").mockImplementation((url) =>
    Promise.resolve({
      data: url === "/dashboard" ? { dashboard } : { summary: summary() },
    }),
  );
  render(
    <Provider store={createStore()}>
      <LearnerAttendance role={role} />
    </Provider>,
  );
  return get;
}

test("student sees percentage, counts, formula and marks", async () => {
  renderLearner("student", { role: "student", student: null });
  await screen.findByText("66.7%");
  expect(screen.getByText(/Attendance is below 75%/)).toBeTruthy();
  expect(screen.getByText(/Leave days aren't counted/)).toBeTruthy();
  expect(screen.getAllByText("Present").length).toBeGreaterThan(1);
  expect(screen.getByRole("cell", { name: "100%" })).toBeTruthy();
});

test("parent requests the selected verified child", async () => {
  const get = renderLearner("parent", {
    role: "parent",
    children: [
      { id: "kid1", name: "Anu Shah", schoolClass: classA, subjects: [] },
      {
        id: "kid2",
        name: "Ila Sen",
        schoolClass: { ...classA, id: "cB", section: "B" },
        subjects: [],
      },
    ],
  });
  await screen.findByText("66.7%");
  expect(get).toHaveBeenCalledWith("/attendance/summary", {
    params: { ...periodRange(currentPeriod()), studentId: "kid1" },
  });
  fireEvent.change(screen.getByLabelText("Showing schoolwork for"), {
    target: { value: "kid2" },
  });
  await waitFor(() =>
    expect(get).toHaveBeenLastCalledWith("/attendance/summary", {
      params: { ...periodRange(currentPeriod()), studentId: "kid2" },
    }),
  );
});
