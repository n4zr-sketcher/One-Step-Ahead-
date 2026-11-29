// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { Workspace } from "../src/components/Workspace.jsx";
import { createStore } from "../src/app/store.js";
import { api } from "../src/services/api.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
test("reports an outage and checks the API again on retry", async () => {
  vi.spyOn(api, "get")
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ data: { status: "ready" } });
  render(
    <Provider store={createStore()}>
      <MemoryRouter>
        <Workspace />
      </MemoryRouter>
    </Provider>,
  );
  await screen.findByText(/workspace is unavailable/);
  fireEvent.click(screen.getByRole("button", { name: "Check connection" }));
  await screen.findByText("Connected to the school database.");
  expect(api.get).toHaveBeenCalledTimes(2);
});
test("announces the pending connection and prevents duplicate checks", async () => {
  vi.spyOn(api, "get").mockImplementation(() => new Promise(() => {}));
  render(
    <Provider store={createStore()}>
      <MemoryRouter>
        <Workspace />
      </MemoryRouter>
    </Provider>,
  );
  expect(screen.getByRole("status").textContent).toMatch(/Checking/);
  expect(screen.getByRole("button").disabled).toBe(true);
});
test("the signed-out home page leads with Sign in; previews are labelled as samples", () => {
  vi.spyOn(api, "get").mockImplementation(() => new Promise(() => {}));
  render(
    <Provider store={createStore()}>
      <MemoryRouter>
        <Workspace />
      </MemoryRouter>
    </Provider>,
  );
  const signIn = screen.getByRole("link", { name: "Sign in" });
  expect(signIn.getAttribute("href")).toBe("/login");
  expect(screen.getByRole("heading", { name: "Layout previews" })).toBeTruthy();
  expect(screen.getByText(/Sample screens with no school data/)).toBeTruthy();
  expect(
    screen.getByRole("link", { name: /Student/ }).getAttribute("href"),
  ).toMatch(/^\/preview\//);
});
