import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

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

test("without AI keys the assistant explains itself; parents have no assistant", async ({
  browser,
}) => {
  const student = await signedIn(browser, "student.anu");
  await student.page.goto("/workspace/assistant");
  await expect(student.page.getByRole("heading", { level: 1 })).toHaveText(
    "AI Assistant",
  );
  await expect(
    student.page.getByText("Assistant not set up yet"),
  ).toBeVisible();
  await expect(student.page.getByRole("button", { name: "Ask" })).toHaveCount(
    0,
  );
  // The message form offers no AI button when the assistant is off.
  const teacher = await signedIn(browser, "teacher.mira");
  await teacher.page.goto("/workspace/messages");
  await teacher.page.getByRole("button", { name: "New message" }).click();
  await expect(
    teacher.page
      .getByRole("dialog", { name: "New message" })
      .getByLabel("Message", { exact: true }),
  ).toBeVisible();
  await expect(
    teacher.page.getByRole("button", { name: "Improve with AI" }),
  ).toHaveCount(0);
  const parent = await signedIn(browser, "parent.kavi");
  await expect(
    parent.page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByText("AI Assistant"),
  ).toHaveCount(0);
  const res = await parent.page.request.get("/api/v1/ai/status");
  expect(res.status()).toBe(403);
  for (const s of [student, teacher, parent]) await s.context.close();
});

for (const scheme of ["light", "dark"]) {
  test(
    "assistant page meets WCAG AA in " + scheme + " mode",
    async ({ browser }) => {
      const { context, page } = await signedIn(browser, "student.dev", 390);
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/workspace/assistant");
      await expect(page.getByText("Assistant not set up yet")).toBeVisible();
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(result.violations).toEqual([]);
      await context.close();
    },
  );
}
