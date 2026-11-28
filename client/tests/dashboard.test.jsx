// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { Provider } from "react-redux";
import { Dashboard } from "../src/features/Dashboard.jsx";
import { createStore } from "../src/app/store.js";
import { api } from "../src/services/api.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const schoolClass = (section) => ({
  id: "c" + section,
  grade: "8",
  section,
  academicYear: "2026–27",
});
const subjects = (teacher) =>
  [
    ["MAT", "Mathematics"],
    ["SCI", "Science"],
    ["SST", "Social Science"],
    ["ENG", "English"],
    ["TAM", "Tamil"],
  ].map(([code, name]) => ({ code, name, teacher: teacher[code] || null }));
function renderWith(role, dashboard) {
  const call = vi.spyOn(api, "get");
  if (dashboard instanceof Error) call.mockRejectedValue(dashboard);
  else call.mockResolvedValue({ data: { dashboard: { role, ...dashboard } } });
  render(
    <Provider store={createStore()}>
      <Dashboard role={role} />
    </Provider>,
  );
  return call;
}

test("teacher sees assigned class counts and subjects", async () => {
  renderWith("teacher", {
    classes: [
      {
        ...schoolClass("A"),
        studentCount: 2,
        subjects: [
          { code: "MAT", name: "Mathematics" },
          { code: "SCI", name: "Science" },
        ],
      },
    ],
    totals: { classes: 1, subjects: 2, assignments: 2, students: 2 },
  });
  expect(screen.getByRole("status").textContent).toMatch(/Loading/);
  await screen.findByRole("heading", { name: "Grade 8 · Section A" });
  expect(screen.getByText("2 students")).toBeTruthy();
  expect(screen.getByText("Mathematics")).toBeTruthy();
  expect(screen.queryByText("Tamil")).toBeNull();
});

test("teacher without assignments sees an empty state", async () => {
  renderWith("teacher", {
    classes: [],
    totals: { classes: 0, subjects: 0, assignments: 0, students: 0 },
  });
  await screen.findByText("No classes assigned yet");
});

test("student sees subjects with teacher names or a clear gap", async () => {
  renderWith("student", {
    student: {
      id: "s1",
      name: "Anu Shah",
      schoolClass: schoolClass("A"),
      subjects: subjects({ MAT: "Mira Shah" }),
    },
  });
  await screen.findByText("Teacher: Mira Shah");
  expect(screen.getAllByText("Teacher not assigned yet")).toHaveLength(4);
});

test("parent switches between verified children", async () => {
  renderWith("parent", {
    children: [
      {
        id: "s1",
        name: "Anu Shah",
        schoolClass: schoolClass("A"),
        subjects: subjects({ MAT: "Mira Shah" }),
      },
      {
        id: "s2",
        name: "Ila Sen",
        schoolClass: schoolClass("B"),
        subjects: subjects({ ENG: "Ravi Das" }),
      },
    ],
  });
  await screen.findByRole("heading", { name: "Anu Shah's subjects" });
  fireEvent.change(screen.getByLabelText("Showing schoolwork for"), {
    target: { value: "s2" },
  });
  const panel = (
    await screen.findByRole("heading", { name: "Ila Sen's subjects" })
  ).closest("section");
  expect(within(panel).getByText("Teacher: Ravi Das")).toBeTruthy();
});

test("parent without linked children sees guidance", async () => {
  renderWith("parent", { children: [] });
  await screen.findByText("No linked child yet");
});

test("load failure offers a retry", async () => {
  const call = renderWith("student", new Error("offline"));
  await screen.findByText(/could not be loaded/);
  call.mockResolvedValue({
    data: { dashboard: { role: "student", student: null } },
  });
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByText("No class enrollment found");
  expect(call).toHaveBeenCalledTimes(2);
});
