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
import { GoogleConnection } from "../src/features/GoogleConnection.jsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const connected = (over = {}) => ({
  available: true,
  connected: true,
  status: "connected",
  googleEmail: "anu.family@gmail.com",
  services: { calendar: true, tasks: true },
  lastSyncAt: "2026-11-29T05:00:00Z",
  sync: { pending: 0, synced: 4, failed: 0, removedInGoogle: 0 },
  ...over,
});
const show = (
  role = "student",
  path = "/workspace/profile",
  notify = () => {},
) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <GoogleConnection role={role} notify={notify} />
    </MemoryRouter>,
  );

test("not connected: explains what is shared and starts Google sign-in", async () => {
  vi.spyOn(api, "get").mockResolvedValue({
    data: { google: { available: true, connected: false } },
  });
  const post = vi.spyOn(api, "post").mockResolvedValue({
    data: { url: "https://accounts.google.com/o/oauth2/v2/auth?x=1" },
  });
  const assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign });
  show("parent");
  expect(
    await screen.findByText(/Nothing about marks or attendance is shared/),
  ).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Connect Google account" }),
  );
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/integrations/google/authorize"),
  );
  expect(assign).toHaveBeenCalledWith(
    "https://accounts.google.com/o/oauth2/v2/auth?x=1",
  );
  vi.unstubAllGlobals();
});

test("connected: shows account, services and status; resync and disconnect", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ data: { google: connected() } });
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValueOnce({
      data: {
        google: connected({
          sync: { pending: 3, synced: 1, failed: 0, removedInGoogle: 0 },
        }),
      },
    })
    .mockResolvedValueOnce({
      data: { google: { available: true, connected: false } },
    });
  const notify = vi.fn();
  show("student", "/workspace/profile", notify);
  expect(await screen.findByText("anu.family@gmail.com")).toBeTruthy();
  expect(screen.getByText("Google Tasks")).toBeTruthy();
  expect(screen.getByText("Up to date")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Sync again" }));
  expect(await screen.findByText("Syncing (3 waiting)")).toBeTruthy();
  expect(post).toHaveBeenCalledWith("/integrations/google/resync");
  fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
  const dialog = await screen.findByRole("dialog", {
    name: "Disconnect Google?",
  });
  expect(dialog.textContent).toMatch(/school records stay as they are/);
  fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/integrations/google/disconnect"),
  );
  expect(
    await screen.findByRole("button", { name: "Connect Google account" }),
  ).toBeTruthy();
});

test("reconnect needed and return messages are explained", async () => {
  vi.spyOn(api, "get").mockResolvedValue({
    data: { google: connected({ status: "reconnect_required" }) },
  });
  show("student", "/workspace/profile?google=denied");
  expect(
    await screen.findByText(/Google connection cancelled. Nothing was shared./),
  ).toBeTruthy();
  expect(screen.getByText(/stopped accepting updates/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Reconnect" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Sync again" }).disabled).toBe(
    true,
  );
});

test("not set up by the school", async () => {
  vi.spyOn(api, "get").mockResolvedValue({
    data: { google: { available: false, connected: false } },
  });
  show("student");
  expect(
    await screen.findByText(/aren't set up by the school yet/),
  ).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: "Connect Google account" }),
  ).toBeNull();
});
