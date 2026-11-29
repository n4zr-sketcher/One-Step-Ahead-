// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { api } from "../src/services/api.js";
import { Assistant } from "../src/features/Assistant.jsx";
import { Messages } from "../src/features/Messages.jsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const status = (over = {}) => ({
  available: true,
  providers: [
    { id: "gemini", label: "Gemini", model: "gemini-test" },
    { id: "nvidia", label: "NVIDIA Nemotron", model: "nemotron-test" },
  ],
  dailyLimit: 40,
  usedToday: 2,
  ...over,
});
const profile = {
  profile: {
    assignments: [
      {
        schoolClass: { id: "c1", grade: "8", section: "A" },
        subjectCode: "MAT",
      },
    ],
  },
};
const mockGet = (ai) =>
  vi.spyOn(api, "get").mockImplementation((path) =>
    Promise.resolve({
      data:
        path === "/ai/status"
          ? { ai }
          : path === "/profile"
            ? profile
            : { announcements: [] },
    }),
  );
const show = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

test("student asks a question and sees an answer with linked school records", async () => {
  mockGet(status());
  const post = vi.spyOn(api, "post").mockResolvedValue({
    data: {
      result: {
        answer: "Your Maths homework is due Friday [H1].",
        sources: [
          {
            ref: "H1",
            label: "Mathematics: Exercise 4",
            link: "/workspace/homework",
          },
        ],
        provider: "gemini",
      },
    },
  });
  show(<Assistant role="student" />);
  expect(
    await screen.findByText(/only sees your own school records/),
  ).toBeTruthy();
  expect(screen.getByText("2 of 40 questions used today.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Ask a question"), {
    target: { value: "When is Maths due?" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      "/ai/chat",
      { provider: "gemini", message: "When is Maths due?" },
      { timeout: 60000 },
    ),
  );
  expect(
    await screen.findByText("Your Maths homework is due Friday [H1]."),
  ).toBeTruthy();
  const source = screen.getByRole("link", {
    name: "[H1] Mathematics: Exercise 4",
  });
  expect(source.getAttribute("href")).toBe("/workspace/homework");
  expect(
    screen.getByText(/Answered by Gemini. AI can make mistakes/),
  ).toBeTruthy();
  expect(screen.getByText("3 of 40 questions used today.")).toBeTruthy();
});

test("teacher summarises a chosen class; errors offer the other model explicitly", async () => {
  mockGet(status());
  const post = vi
    .spyOn(api, "post")
    .mockRejectedValueOnce({
      response: {
        data: {
          error: "ai_timeout",
          provider: "gemini",
          alternatives: ["nvidia"],
        },
      },
    })
    .mockResolvedValue({
      data: {
        result: { answer: "Class summary.", sources: [], provider: "nvidia" },
      },
    });
  show(<Assistant role="teacher" />);
  const summarise = await screen.findByRole("button", {
    name: "Summarise this class",
  });
  await waitFor(() =>
    expect(screen.getByLabelText("Class and subject").value).toBe("c1:MAT"),
  );
  fireEvent.click(summarise);
  expect(
    await screen.findByText("The assistant took too long to answer."),
  ).toBeTruthy();
  expect(post).toHaveBeenCalledWith(
    "/ai/summarize",
    { provider: "gemini", classId: "c1", subjectCode: "MAT" },
    { timeout: 60000 },
  );
  fireEvent.click(screen.getByRole("button", { name: "Try NVIDIA Nemotron" }));
  expect(await screen.findByText("Class summary.")).toBeTruthy();
  expect(post).toHaveBeenLastCalledWith(
    "/ai/summarize",
    { provider: "nvidia", classId: "c1", subjectCode: "MAT" },
    { timeout: 60000 },
  );
  expect(screen.getByText(/Answered by NVIDIA Nemotron/)).toBeTruthy();
});

test("not set up: explains, and offers no AI controls", async () => {
  mockGet(status({ available: false, providers: [] }));
  show(<Assistant role="student" />);
  expect(await screen.findByText("Assistant not set up yet")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Ask" })).toBeNull();
});

test("Improve with AI suggests wording; the teacher chooses, and nothing is sent", async () => {
  mockGet(status());
  const post = vi.spyOn(api, "post").mockResolvedValue({
    data: {
      result: { draft: "Dear families, please bring a ruler tomorrow." },
    },
  });
  show(<Messages role="teacher" notify={() => {}} />);
  const open = await screen.findByRole("button", { name: "New message" });
  await waitFor(() => expect(open.disabled).toBe(false));
  fireEvent.click(open);
  fireEvent.change(screen.getByLabelText("Message"), {
    target: { value: "bring ruler tmrw" },
  });
  fireEvent.click(
    await screen.findByRole("button", { name: "Improve with AI" }),
  );
  const box = await screen.findByRole("region", { name: "Suggested wording" });
  expect(box.textContent).toMatch(
    /nothing is sent until you press Send message/,
  );
  expect(post).toHaveBeenCalledWith(
    "/ai/rewrite",
    { provider: "gemini", draft: "bring ruler tmrw" },
    { timeout: 60000 },
  );
  expect(post).not.toHaveBeenCalledWith("/announcements", expect.anything());
  fireEvent.click(screen.getByRole("button", { name: "Use this wording" }));
  expect(screen.getByLabelText("Message").value).toBe(
    "Dear families, please bring a ruler tomorrow.",
  );
  expect(post).toHaveBeenCalledTimes(1);
});
