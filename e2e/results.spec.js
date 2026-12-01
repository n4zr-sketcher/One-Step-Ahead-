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
  await page.goto("/workspace/results");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Marks & Results",
  );
  return { context, page };
}

const axe = async (page) => {
  await animationsDone(page);
  return new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
};
const settled = (page) =>
  expect(page.locator(".MuiDialog-container").last()).toHaveCSS("opacity", "1");
const row = (page, name) => page.locator("tr").filter({ hasText: name });

test("drafts stay hidden; publishing and corrections reach families", async ({
  browser,
}) => {
  test.setTimeout(120000); // several accounts sign in
  const name = "Mental maths check";

  const teacher = await signedIn(browser, "teacher.mira");
  const t = teacher.page;
  await t.getByRole("button", { name: "New assessment" }).click();
  const form = t.getByRole("dialog", { name: "New assessment" });
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Maximum marks").fill("20");
  await form.getByLabel("Pass marks").fill("8");
  await form.getByRole("button", { name: "Create assessment" }).click();
  const sheet = t.getByRole("dialog", { name });
  await sheet.getByLabel("Marks for Anu Shah").fill("18");
  await sheet.getByLabel("Absent: Dev Roy").check();
  await sheet.getByRole("button", { name: "Save marks" }).click();
  await expect(t.getByText("Marks saved as a draft.")).toBeVisible();
  await expect(sheet.getByText("Draft", { exact: true })).toBeVisible();

  // The draft is invisible to the student.
  const anu = await signedIn(browser, "student.anu", 390);
  await expect(anu.page.getByText("No results yet")).toBeVisible();

  await sheet.getByRole("button", { name: "Publish results" }).click();
  await t
    .getByRole("dialog", { name: "Publish results?" })
    .getByRole("button", { name: "Publish" })
    .click();
  await expect(t.getByText("Results published.")).toBeVisible();

  await anu.page.reload();
  await expect(row(anu.page, name)).toContainText("18 / 20");
  await expect(row(anu.page, name)).toContainText("90%");
  await expect(
    anu.page.getByRole("img", { name: "Results over time" }),
  ).toBeVisible();
  await anu.page.screenshot({
    path: test.info().outputPath("student.png"),
    fullPage: true,
  });
  expect(
    await anu.page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  // A correction stays hidden until it is published.
  await sheet.getByLabel("Marks for Anu Shah").fill("16");
  await sheet.getByRole("button", { name: "Save marks" }).click();
  await expect(sheet.getByText("Changes not published")).toBeVisible();
  await anu.page.reload();
  await expect(row(anu.page, name)).toContainText("18 / 20");
  await sheet.getByRole("button", { name: "Publish corrections" }).click();
  await t
    .getByRole("dialog", { name: "Publish corrections?" })
    .getByRole("button", { name: "Publish" })
    .click();
  await expect(t.getByText("Corrections published.")).toBeVisible();
  await t.screenshot({ path: test.info().outputPath("teacher.png") });
  await anu.page.reload();
  await expect(row(anu.page, name)).toContainText("16 / 20");
  // Close each window once it's done, to keep memory use low.
  await teacher.context.close();
  await anu.context.close();

  const dev = await signedIn(browser, "student.dev");
  await expect(row(dev.page, name)).toContainText("Absent");
  await dev.context.close();

  const kavi = await signedIn(browser, "parent.kavi");
  await expect(row(kavi.page, name)).toContainText("16 / 20");
  await kavi.page.getByRole("button", { name: "Report card" }).click();
  const report = kavi.page.getByRole("dialog", { name: "Report card" });
  await expect(report.getByRole("heading", { name: "Anu Shah" })).toBeVisible();
  await report.getByRole("button", { name: "Close" }).click();
  await kavi.page
    .getByLabel("Showing schoolwork for")
    .selectOption({ label: "Ila Sen — Grade 8 · Section B" });
  await expect(kavi.page.getByText("No results yet")).toBeVisible();

  await kavi.context.close();
});

for (const scheme of ["light", "dark"]) {
  test(
    "results pages meet WCAG AA in " + scheme + " mode",
    async ({ browser }) => {
      test.setTimeout(60000);
      const teacher = await signedIn(browser, "teacher.mira");
      const t = teacher.page;
      await t.emulateMedia({ colorScheme: scheme });
      await expect(t.locator(".session-card").first()).toBeVisible();
      expect((await axe(t)).violations, "teacher list").toEqual([]);
      await t.locator(".session-card").first().click();
      await expect(t.getByLabel("Marks for Anu Shah")).toBeVisible();
      await settled(t);
      expect((await axe(t)).violations, "marks sheet").toEqual([]);

      const student = await signedIn(browser, "student.anu");
      const s = student.page;
      await s.emulateMedia({ colorScheme: scheme });
      await expect(
        s.getByRole("img", { name: "Results over time" }),
      ).toBeVisible();
      expect((await axe(s)).violations, "results").toEqual([]);
      await s.getByRole("button", { name: "Report card" }).click();
      await expect(
        s.getByRole("dialog", { name: "Report card" }).getByRole("heading", {
          name: "Anu Shah",
        }),
      ).toBeVisible();
      await settled(s);
      expect((await axe(s)).violations, "report card").toEqual([]);
      await teacher.context.close();
      await student.context.close();
    },
  );
}
