import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const password = process.env.E2E_SEED_PASSWORD;

async function signedIn(browser, alias, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    ...options,
  });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(alias + "@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Overview");
  return { context, page };
}
const animationOf = (locator) =>
  locator.evaluate((el) => getComputedStyle(el).animationName);

test("slow lists show an accessible skeleton, then the content", async ({
  browser,
}) => {
  const { context, page } = await signedIn(browser, "student.anu");
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route("**/api/v1/homework?*", async (route) => {
    await held;
    await route.continue();
  });
  await page.getByRole("link", { name: "Homework" }).first().click();
  const loading = page
    .getByRole("status")
    .filter({ hasText: "Loading homework…" });
  await expect(loading).toBeVisible();
  await expect(loading.locator(".MuiSkeleton-root").first()).toBeVisible();
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(axe.violations).toEqual([]);
  release();
  await expect(loading).toHaveCount(0);
  await context.close();
});

test("pages animate in, and not at all when reduced motion is requested", async ({
  browser,
}) => {
  const normal = await signedIn(browser, "student.anu");
  expect(await animationOf(normal.page.locator(".page-enter"))).toBe(
    "osa-rise",
  );
  await normal.context.close();

  const calm = await signedIn(browser, "student.anu", {
    reducedMotion: "reduce",
  });
  expect(await animationOf(calm.page.locator(".page-enter"))).toBe("none");
  await calm.context.close();
});

test("the bell rings and announces when a new notification arrives", async ({
  browser,
}) => {
  const { context, page } = await signedIn(browser, "student.anu");
  let unread = 1;
  await page.route("**/api/v1/notifications?status=unread", (route) =>
    route.fulfill({
      json: { notifications: [], unread },
    }),
  );
  const refresh = () =>
    page.evaluate(() => window.dispatchEvent(new Event("osa:notifications")));
  await refresh();
  const bell = page.getByRole("link", { name: /^Notifications/ });
  await expect(bell).toHaveAccessibleName("Notifications, 1 unread");
  unread = 3;
  await refresh();
  await expect(bell).toHaveAccessibleName("Notifications, 3 unread");
  await expect(bell.locator(".bell-icon.ring")).toHaveCount(1);
  await expect(
    page
      .locator("[aria-live=polite]")
      .filter({ hasText: "2 new notifications" }),
  ).toHaveCount(1);
  await context.close();
});
