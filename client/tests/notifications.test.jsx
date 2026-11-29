// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { api } from "../src/services/api.js";
import { Notifications } from "../src/features/Notifications.jsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const item = (over = {}) => ({
  id: "n1",
  category: "homework",
  title: "New homework: Mathematics – Exercise 4.2",
  body: "New Mathematics homework has been set.",
  link: "/workspace/homework",
  read: false,
  createdAt: "2026-11-29T05:00:00Z",
  ...over,
});

function renderInbox(notify = () => {}) {
  return render(
    <MemoryRouter initialEntries={["/workspace/notifications"]}>
      <Routes>
        <Route
          path="/workspace/notifications"
          element={<Notifications notify={notify} />}
        />
        <Route path="/workspace/homework" element={<p>Homework page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

test("opening an unread notification marks it read and follows its link", async () => {
  vi.spyOn(api, "get").mockResolvedValue({
    data: {
      notifications: [item(), item({ id: "n2", title: "Old one", read: true })],
      unread: 1,
    },
  });
  const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
  const bell = vi.fn();
  window.addEventListener("osa:notifications", bell);
  renderInbox();
  const unread = await screen.findByRole("button", {
    name: /^Unread:\s*New homework/,
  });
  expect(screen.getByRole("button", { name: /^Old one/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Unread (1)" })).toBeTruthy();
  fireEvent.click(unread);
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/notifications/n1/read"),
  );
  expect(await screen.findByText("Homework page")).toBeTruthy();
  expect(bell).toHaveBeenCalled();
  window.removeEventListener("osa:notifications", bell);
});

test("mark all as read, and the empty and unread filters", async () => {
  const get = vi
    .spyOn(api, "get")
    .mockResolvedValueOnce({ data: { notifications: [item()], unread: 1 } })
    .mockResolvedValue({ data: { notifications: [], unread: 0 } });
  const post = vi.spyOn(api, "post").mockResolvedValue({ data: { unread: 0 } });
  const notify = vi.fn();
  renderInbox(notify);
  fireEvent.click(
    await screen.findByRole("button", { name: "Mark all as read" }),
  );
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/notifications/read-all"),
  );
  expect(notify).toHaveBeenCalledWith({
    message: "All notifications marked as read.",
  });
  expect(await screen.findByText("No notifications yet")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Unread (0)" }));
  await waitFor(() =>
    expect(get).toHaveBeenLastCalledWith("/notifications", {
      params: { status: "unread" },
    }),
  );
  expect(await screen.findByText("You're all caught up")).toBeTruthy();
});

test("a load failure offers a retry", async () => {
  vi.spyOn(api, "get")
    .mockRejectedValueOnce(new Error("down"))
    .mockResolvedValue({
      data: { notifications: [item({ read: true })], unread: 0 },
    });
  renderInbox();
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText(/New homework: Mathematics/)).toBeTruthy();
});
