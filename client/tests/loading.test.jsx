// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import {
  act,
  cleanup,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import {
  LoadingBlock,
  PageLoader,
  ThinkingDots,
} from "../src/components/Loading.jsx";
import { useBellRing } from "../src/features/Notifications.jsx";

afterEach(cleanup);

test("a loading block is one status region named by its label", () => {
  const { container } = render(
    <LoadingBlock label="Loading homework…" variant="list" rows={2} />,
  );
  const status = screen.getByRole("status");
  expect(status.textContent).toBe("Loading homework…");
  // The skeleton shapes are hidden from assistive technology.
  expect(
    container.querySelector(".loading-shape").getAttribute("aria-hidden"),
  ).toBe("true");
  expect(container.querySelectorAll(".skeleton-row")).toHaveLength(2);
});

test("every skeleton shape renders, and unknown shapes fall back to a list", () => {
  for (const variant of ["list", "cards", "table", "line", "other"]) {
    const { unmount } = render(
      <LoadingBlock label={"Loading " + variant} variant={variant} panel />,
    );
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Loading " + variant);
    expect(status.className).toContain("panel");
    expect(status.querySelector(".MuiSkeleton-root")).not.toBeNull();
    unmount();
  }
});

test("the page loader and thinking indicator announce their text", () => {
  render(<PageLoader label="Loading workspace…" />);
  const page = screen.getByRole("status");
  expect(page.tagName).toBe("MAIN");
  expect(page.textContent).toBe("Loading workspace…");
  cleanup();
  render(<ThinkingDots />);
  expect(screen.getByRole("status").textContent).toBe("Thinking…");
});

test("the bell rings silently on first load and announces new arrivals", () => {
  const { result, rerender } = renderHook(({ n }) => useBellRing(n), {
    initialProps: { n: null },
  });
  expect(result.current).toEqual({ ring: 0, message: "" });
  // First count after loading: ring, but don't announce old notifications.
  rerender({ n: 2 });
  expect(result.current).toEqual({ ring: 1, message: "" });
  act(() => rerender({ n: 3 }));
  expect(result.current).toEqual({ ring: 2, message: "1 new notification" });
  act(() => rerender({ n: 6 }));
  expect(result.current).toEqual({ ring: 3, message: "3 new notifications" });
  // Reading notifications lowers the count without ringing.
  act(() => rerender({ n: 0 }));
  expect(result.current.ring).toBe(3);
});

test("no ring when there is nothing unread on first load", () => {
  const { result, rerender } = renderHook(({ n }) => useBellRing(n), {
    initialProps: { n: null },
  });
  rerender({ n: 0 });
  expect(result.current.ring).toBe(0);
});
