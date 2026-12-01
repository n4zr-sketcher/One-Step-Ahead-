import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { animationsDone } from "./settle.js";

const password = process.env.E2E_SEED_PASSWORD;

async function signedIn(browser, alias, width = 1280) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
  });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(alias + "@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Overview");
  return { context, page };
}
const axe = async (page) => {
  await animationsDone(page);
  return new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
};

test("teacher message reaches the right families' bell and inbox", async ({
  browser,
}) => {
  test.setTimeout(210000);
  const teacher = await signedIn(browser, "teacher.mira");
  const t = teacher.page;
  await t.goto("/workspace/messages");
  await expect(t.getByRole("heading", { level: 1 })).toHaveText("Messages");
  await t.getByRole("button", { name: "New message" }).click();
  const form = t.getByRole("dialog", { name: "New message" });
  await form
    .getByLabel("Class and subject")
    .selectOption({ label: "Class 8 A — MAT" });
  await form.getByLabel("Title").fill("Sports day kit");
  await form.getByLabel("Message").fill("Bring white shoes on Friday.");
  await form.getByLabel(/Important/).check();
  await form.getByRole("button", { name: "Preview" }).click();
  const check = t.getByRole("dialog", { name: "Check your message" });
  await expect(check.getByText("Bring white shoes on Friday.")).toBeVisible();
  await check.getByRole("button", { name: "Send message" }).click();
  // Email is off in browser tests, and the teacher is told so.
  await expect(
    t.getByText("School email is unavailable, so no email was sent."),
  ).toBeVisible();
  await expect(
    t.getByRole("heading", { name: "Sports day kit" }),
  ).toBeVisible();

  // Kavi (Anu's parent, 8A) gets a bell entry once the worker has run.
  const parent = await signedIn(browser, "parent.kavi");
  const p = parent.page;
  await expect
    .poll(
      async () =>
        (await (await p.request.get("/api/v1/notifications")).json()).unread,
      { timeout: 120000, intervals: [3000] },
    )
    .toBeGreaterThan(0);
  await p.reload();
  await p.getByRole("link", { name: /Notifications, \d+ unread/ }).click();
  await expect(p.getByRole("heading", { level: 1 })).toHaveText(
    "Notifications",
  );
  await p
    .getByRole("button", { name: /Unread:\s*Important: Sports day kit/ })
    .click();
  await expect(p.getByRole("heading", { level: 1 })).toHaveText("Messages");
  await expect(
    p.getByRole("heading", { name: "Sports day kit" }),
  ).toBeVisible();
  await p.goto("/workspace/notifications");
  await expect(
    p.getByRole("button", { name: /^Important: Sports day kit/ }),
  ).toBeVisible(); // now read

  // Leela (8B parent) sees neither the message nor a notification.
  const other = await signedIn(browser, "parent.leela");
  const o = other.page;
  await o.goto("/workspace/messages");
  await expect(o.getByText("No messages yet")).toBeVisible();
  await o.goto("/workspace/notifications");
  await expect(o.getByText("No notifications yet")).toBeVisible();

  for (const s of [teacher, parent, other]) await s.context.close();
});

for (const scheme of ["light", "dark"]) {
  test(
    "messages and notifications meet WCAG AA in " + scheme + " mode",
    async ({ browser }) => {
      const { context, page } = await signedIn(browser, "parent.kavi", 390);
      await page.emulateMedia({ colorScheme: scheme });
      for (const section of ["messages", "notifications", "profile"]) {
        await page.goto("/workspace/" + section);
        await expect(page.getByRole("status")).toHaveCount(0);
        const result = await axe(page);
        expect(result.violations, section).toEqual([]);
      }
      await context.close();
    },
  );
}
