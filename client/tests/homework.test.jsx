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
import { Homework } from "../src/features/Homework.jsx";
import { addDays, todayKey } from "../src/utils/schoolDates.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const classA = { id: "cA", grade: "8", section: "A", academicYear: "2026–27" };
const item = (over = {}) => ({
  id: "h1",
  schoolClass: classA,
  subjectCode: "MAT",
  subjectName: "Mathematics",
  title: "Fractions worksheet",
  description: "Questions 1–10",
  dueDate: addDays(todayKey(), 2),
  dueTime: "17:00",
  version: 1,
  ...over,
});
const dashboards = {
  teacher: {
    role: "teacher",
    classes: [
      {
        ...classA,
        studentCount: 2,
        subjects: [{ code: "MAT", name: "Mathematics" }],
      },
    ],
    totals: {},
    upcomingSessions: [],
  },
  student: { role: "student", student: null },
  parent: {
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
  },
};

function setup(role, homework) {
  const get = vi.spyOn(api, "get").mockImplementation((url) =>
    Promise.resolve({
      data:
        url === "/dashboard"
          ? { dashboard: dashboards[role] }
          : url === "/sessions"
            ? { sessions: [] }
            : url.startsWith("/homework/")
              ? { homework: homework.detail }
              : { homework: homework.list },
    }),
  );
  const notify = vi.fn();
  render(
    <Provider store={createStore()}>
      <Homework role={role} notify={notify} />
    </Provider>,
  );
  return { get, notify };
}

test("teacher sees completion counts and sets homework", async () => {
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValue({ data: { homework: item({ id: "h2" }) } });
  const { notify } = setup("teacher", {
    list: [
      item({ counts: { students: 2, completed: 1, pending: 0, overdue: 1 } }),
    ],
  });
  await screen.findByText(/1 of 2 done · 1 overdue/);
  fireEvent.click(screen.getByRole("button", { name: "Set homework" }));
  const dialog = await screen.findByRole("dialog", { name: "Set homework" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Set homework" }));
  expect(await within(dialog).findByText("Enter a title.")).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByLabelText("Title"), {
    target: { value: "Times tables" },
  });
  fireEvent.change(within(dialog).getByLabelText("Due time (optional)"), {
    target: { value: "16:30" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Set homework" }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/homework", {
      classId: "cA",
      subjectCode: "MAT",
      title: "Times tables",
      description: "",
      dueDate: addDays(todayKey(), 1),
      dueTime: "16:30",
    }),
  );
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith({ message: "Homework set." }),
  );
});

test("teacher sees each student's status and can remove", async () => {
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValue({ data: { id: "h1", removed: true } });
  const { notify } = setup("teacher", {
    list: [
      item({ counts: { students: 2, completed: 1, pending: 1, overdue: 0 } }),
    ],
    detail: item({
      students: [
        {
          id: "s1",
          name: "Anu Shah",
          status: "completed",
          completedLate: false,
        },
        { id: "s2", name: "Dev Roy", status: "overdue", completedLate: false },
      ],
    }),
  });
  fireEvent.click(
    await screen.findByRole("button", { name: /Fractions worksheet/ }),
  );
  const dialog = await screen.findByRole("dialog", {
    name: "Fractions worksheet",
  });
  expect(await within(dialog).findByText("Done")).toBeTruthy();
  expect(within(dialog).getByText("Overdue")).toBeTruthy();
  fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
  const confirm = await screen.findByRole("dialog", {
    name: "Remove this homework?",
  });
  fireEvent.click(
    within(confirm).getByRole("button", { name: "Remove homework" }),
  );
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/homework/h1/remove", { version: 1 }),
  );
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith({ message: "Homework removed." }),
  );
});

test("student marks their own homework done with its version", async () => {
  const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
  const { get, notify } = setup("student", {
    list: [
      item({
        progress: { status: "pending", version: 1, completedLate: false },
      }),
      item({
        id: "h2",
        title: "Lab report",
        progress: { status: "overdue", version: 1, completedLate: false },
      }),
    ],
  });
  await screen.findByText("Fractions worksheet");
  expect(
    screen.getByText("To do", { selector: ".MuiChip-label" }),
  ).toBeTruthy();
  expect(
    screen.getByText("Overdue", { selector: ".MuiChip-label" }),
  ).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Mark as done: Fractions worksheet" }),
  );
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith("/homework/h1/progress", {
      status: "completed",
      version: 1,
    }),
  );
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith({ message: "Marked as done." }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Overdue" }));
  await waitFor(() =>
    expect(get).toHaveBeenLastCalledWith("/homework", {
      params: { status: "overdue" },
    }),
  );
});

test("parents see the selected child's homework read-only", async () => {
  const { get } = setup("parent", {
    list: [
      item({
        progress: { status: "completed", version: 2, completedLate: true },
      }),
    ],
  });
  await screen.findByText("Fractions worksheet");
  expect(screen.getByText(/finished late/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Mark as/ })).toBeNull();
  expect(get).toHaveBeenCalledWith("/homework", {
    params: { studentId: "kid1" },
  });
  fireEvent.change(screen.getByLabelText("Showing schoolwork for"), {
    target: { value: "kid2" },
  });
  await waitFor(() =>
    expect(get).toHaveBeenLastCalledWith("/homework", {
      params: { studentId: "kid2" },
    }),
  );
});

test("empty filters explain themselves", async () => {
  setup("student", { list: [] });
  await screen.findByText("No homework has been set yet.");
});
