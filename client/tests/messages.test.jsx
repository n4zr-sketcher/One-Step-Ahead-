// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { api } from "../src/services/api.js";
import { EmailSettings } from "../src/features/Profile.jsx";
import { Messages } from "../src/features/Messages.jsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const prefs = {
  sessions: true,
  homework: true,
  attendance: true,
  results: true,
  messages: true,
};
const profile = (over = {}) => ({
  role: "parent",
  emailUpdates: true,
  emailPreferences: prefs,
  emailDelivery: "ready",
  ...over,
});

test("email settings save one topic at a time", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ data: { profile: profile() } });
  const patch = vi.spyOn(api, "patch").mockResolvedValue({
    data: {
      profile: profile({ emailPreferences: { ...prefs, homework: false } }),
    },
  });
  const notify = vi.fn();
  render(<EmailSettings notify={notify} />);
  const homework = await screen.findByRole("switch", { name: /Homework/ });
  expect(homework.checked).toBe(true);
  fireEvent.click(homework);
  await waitFor(() =>
    expect(patch).toHaveBeenCalledWith("/profile", {
      emailPreferences: { homework: false },
    }),
  );
  await waitFor(() => expect(homework.checked).toBe(false));
  expect(notify).toHaveBeenCalledWith({ message: "Homework email off." });
  expect(screen.getByText(/security email is always sent/)).toBeTruthy();
});

test("master switch off disables topics; unavailable email is explained", async () => {
  vi.spyOn(api, "get").mockResolvedValue({
    data: {
      profile: profile({ emailUpdates: false, emailDelivery: "disabled" }),
    },
  });
  render(<EmailSettings notify={() => {}} />);
  const topic = await screen.findByRole("switch", {
    name: /Attendance alerts/,
  });
  expect(topic.disabled).toBe(true);
  expect(screen.getByText(/has not turned on email yet/)).toBeTruthy();
});

test("teachers are told they get security email only", async () => {
  vi.spyOn(api, "get").mockResolvedValue({
    data: { profile: profile({ role: "teacher" }) },
  });
  render(<EmailSettings notify={() => {}} />);
  expect(await screen.findByText(/only security email/)).toBeTruthy();
});

test("families read messages; important ones are marked", async () => {
  vi.spyOn(api, "get").mockResolvedValue({
    data: {
      announcements: [
        {
          id: "1",
          title: "Trip forms",
          body: "<b>Return</b> by Friday",
          important: true,
          audience: "everyone",
          subjectName: "Mathematics",
          schoolClass: { id: "c", grade: "8", section: "A" },
          teacherName: "Mira",
          createdAt: "2026-11-29T05:00:00Z",
        },
      ],
    },
  });
  render(<Messages role="parent" notify={() => {}} />);
  expect(await screen.findByText("Trip forms")).toBeTruthy();
  expect(screen.getByText("Important")).toBeTruthy();
  expect(screen.getByText("<b>Return</b> by Friday")).toBeTruthy();
  expect(screen.getByText(/Mathematics · Class 8 A · Mira/)).toBeTruthy();
});

test("teacher previews before sending, and is told when email is unavailable", async () => {
  vi.spyOn(api, "get").mockImplementation((path) =>
    Promise.resolve({
      data:
        path === "/profile"
          ? {
              profile: {
                assignments: [
                  {
                    schoolClass: { id: "c1", grade: "8", section: "A" },
                    subjectCode: "MAT",
                  },
                ],
              },
            }
          : { announcements: [] },
    }),
  );
  const post = vi.spyOn(api, "post").mockResolvedValue({
    data: { announcement: {}, emailDelivery: "unavailable" },
  });
  const notify = vi.fn();
  render(<Messages role="teacher" notify={notify} />);
  const open = await screen.findByRole("button", { name: "New message" });
  await waitFor(() => expect(open.disabled).toBe(false));
  fireEvent.click(open);
  fireEvent.change(screen.getByLabelText("Class and subject"), {
    target: { value: "c1:MAT" },
  });
  fireEvent.change(screen.getByLabelText("Title"), {
    target: { value: "Exam" },
  });
  fireEvent.change(screen.getByLabelText("Message"), {
    target: { value: "Bring a pen" },
  });
  fireEvent.click(screen.getByLabelText(/Important/));
  fireEvent.click(screen.getByRole("button", { name: "Preview" }));
  expect(await screen.findByText("Check your message")).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/announcements", {
      classId: "c1",
      subjectCode: "MAT",
      title: "Exam",
      body: "Bring a pen",
      audience: "everyone",
      important: true,
    }),
  );
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith({
      message:
        "Message posted. School email is unavailable, so no email was sent.",
    }),
  );
});
