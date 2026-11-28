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
import { Sessions, rangeFor } from "../src/features/Sessions.jsx";
import { createStore } from "../src/app/store.js";
import { api } from "../src/services/api.js";
import { addDays, todayKey } from "../src/utils/schoolDates.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const today = todayKey();
const classA = { id: "cA", grade: "8", section: "A", academicYear: "2026–27" };
const classB = { id: "cB", grade: "8", section: "B", academicYear: "2026–27" };
const lesson = (over = {}) => ({
  id: "s1",
  schoolClass: classA,
  subjectCode: "MAT",
  subjectName: "Mathematics",
  teacher: "Mira Shah",
  topic: "Fractions",
  description: "Bring a ruler",
  date: today,
  startTime: "09:00",
  endTime: "09:45",
  status: "scheduled",
  recurring: false,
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
        subjects: [
          { code: "MAT", name: "Mathematics" },
          { code: "SCI", name: "Science" },
        ],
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
      { id: "kid2", name: "Ila Sen", schoolClass: classB, subjects: [] },
    ],
  },
};

function setup(role, sessions = [lesson()]) {
  const get = vi.spyOn(api, "get").mockImplementation((url) =>
    Promise.resolve({
      data:
        url === "/dashboard"
          ? { dashboard: dashboards[role] }
          : {
              sessions: typeof sessions === "function" ? sessions() : sessions,
            },
    }),
  );
  const notify = vi.fn();
  render(
    <Provider store={createStore()}>
      <Sessions role={role} notify={notify} />
    </Provider>,
  );
  return { get, notify };
}

test("ranges cover day, Monday-first week, month and four weeks", () => {
  expect(rangeFor("day", "2026-12-02")).toEqual({
    from: "2026-12-02",
    to: "2026-12-02",
  });
  expect(rangeFor("week", "2026-12-02")).toEqual({
    from: "2026-11-30",
    to: "2026-12-06",
  });
  expect(rangeFor("month", "2027-02-10")).toEqual({
    from: "2027-02-01",
    to: "2027-02-28",
  });
  expect(rangeFor("list", "2026-12-02").to).toBe("2026-12-29");
});

test("student sees classes read-only with written status", async () => {
  setup("student", [
    lesson(),
    lesson({
      id: "s2",
      status: "cancelled",
      startTime: "11:00",
      endTime: "11:30",
    }),
  ]);
  const card = await screen.findByRole("button", {
    name: /09:00–09:45.*Mathematics.*Fractions.*Scheduled/,
  });
  expect(screen.getByText("Cancelled")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Schedule a class" })).toBeNull();
  fireEvent.click(card);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Bring a ruler")).toBeTruthy();
  expect(within(dialog).queryByRole("button", { name: "Edit" })).toBeNull();
  expect(
    within(dialog).queryByRole("button", { name: "Cancel class" }),
  ).toBeNull();
});

test("switching views requests the matching date range", async () => {
  const { get } = setup("student");
  await screen.findByRole("button", { name: /Mathematics/ });
  fireEvent.click(screen.getByRole("button", { name: "Month" }));
  await waitFor(() =>
    expect(get).toHaveBeenLastCalledWith("/sessions", {
      params: rangeFor("month", today),
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Next month" }));
  await waitFor(() =>
    expect(get.mock.lastCall[1].params.from > today.slice(0, 8)).toBe(true),
  );
});

test("parent requests sessions for the selected verified child", async () => {
  const { get } = setup("parent");
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith("/sessions", {
      params: { ...rangeFor("week", today), studentId: "kid1" },
    }),
  );
  fireEvent.change(screen.getByLabelText("Showing schoolwork for"), {
    target: { value: "kid2" },
  });
  await waitFor(() =>
    expect(get).toHaveBeenLastCalledWith("/sessions", {
      params: { ...rangeFor("week", today), studentId: "kid2" },
    }),
  );
});

test("teacher form checks times before sending", async () => {
  const post = vi.spyOn(api, "post");
  setup("teacher", []);
  fireEvent.click(
    await screen.findByRole("button", { name: "Schedule a class" }),
  );
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Start time"), {
    target: { value: "10:00" },
  });
  fireEvent.change(within(dialog).getByLabelText("Finish time"), {
    target: { value: "09:30" },
  });
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Schedule class" }),
  );
  expect(
    await within(dialog).findByText(
      "The finish time must be after the start time.",
    ),
  ).toBeTruthy();
  expect(within(dialog).getByText("Enter a topic for the class.")).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
});

test("teacher schedules a weekly class and sees conflicts explained", async () => {
  const date = addDays(today, 2);
  const post = vi
    .spyOn(api, "post")
    .mockRejectedValueOnce({
      response: {
        status: 409,
        data: { error: "session_conflict", dates: [date] },
      },
    })
    .mockResolvedValueOnce({
      data: {
        sessions: [
          lesson({ date }),
          lesson({ id: "s9", date: addDays(date, 7) }),
        ],
      },
    });
  const { notify } = setup("teacher", []);
  fireEvent.click(
    await screen.findByRole("button", { name: "Schedule a class" }),
  );
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Class and subject"), {
    target: { value: "cA|SCI" },
  });
  fireEvent.change(within(dialog).getByLabelText("Date"), {
    target: { value: date },
  });
  fireEvent.change(within(dialog).getByLabelText("Topic"), {
    target: { value: "Light" },
  });
  fireEvent.change(within(dialog).getByLabelText("Repeat"), {
    target: { value: "1" },
  });
  const submit = within(dialog).getByRole("button", { name: "Schedule class" });
  fireEvent.click(submit);
  expect(
    await within(dialog).findByText(/clashes with another class/),
  ).toBeTruthy();
  expect(post).toHaveBeenCalledWith("/sessions", {
    classId: "cA",
    subjectCode: "SCI",
    date,
    startTime: "09:00",
    endTime: "09:45",
    topic: "Light",
    description: "",
    repeatWeeks: 1,
  });
  fireEvent.click(submit);
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith({
      message: "2 weekly classes scheduled.",
    }),
  );
});

test("teacher cancels a class with a reason", async () => {
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValue({ data: { session: lesson({ status: "cancelled" }) } });
  const { notify } = setup("teacher");
  fireEvent.click(
    await screen.findByRole("button", { name: /Mathematics.*Fractions/ }),
  );
  fireEvent.click(await screen.findByRole("button", { name: "Cancel class" }));
  const confirm = await screen.findByRole("dialog", {
    name: "Cancel this class?",
  });
  fireEvent.change(within(confirm).getByLabelText("Reason (optional)"), {
    target: { value: "Sports day" },
  });
  fireEvent.click(
    within(confirm).getByRole("button", { name: "Cancel class" }),
  );
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/sessions/s1/cancel", {
      version: 1,
      reason: "Sports day",
    }),
  );
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith({ message: "Class cancelled." }),
  );
});

test("load failure offers a retry", async () => {
  let fail = true;
  vi.spyOn(api, "get").mockImplementation((url) => {
    if (url === "/dashboard")
      return Promise.resolve({ data: { dashboard: dashboards.student } });
    if (fail) return Promise.reject(new Error("offline"));
    return Promise.resolve({ data: { sessions: [lesson()] } });
  });
  render(
    <Provider store={createStore()}>
      <Sessions role="student" notify={() => {}} />
    </Provider>,
  );
  await screen.findByText(/Classes could not be loaded/);
  fail = false;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByRole("button", { name: /Mathematics/ });
});
