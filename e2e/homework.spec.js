import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { animationsDone } from "./settle.js";

const password = process.env.E2E_SEED_PASSWORD;

function schoolDate(offsetDays) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  const d = new Date(today + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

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
  await page.goto("/workspace/homework");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Homework",
  );
  return { context, page };
}

const axe = async (page) => {
  await animationsDone(page);
  return new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
};
const card = (page, title) =>
  page.locator(".homework-item").filter({ hasText: title });

test("each student's progress is their own; parents only read", async ({
  browser,
}) => {
  test.setTimeout(90000); // several accounts sign in
  const title = "Poem recital practice";

  const teacher = await signedIn(browser, "teacher.mira");
  const t = teacher.page;
  await t.getByRole("button", { name: "Set homework" }).click();
  const form = t.getByRole("dialog", { name: "Set homework" });
  await form.getByLabel("Title").fill(title);
  await form.getByLabel("Instructions (optional)").fill("Learn verses 1–2.");
  await form.getByLabel("Due date").fill(schoolDate(2));
  await form.getByLabel("Due time (optional)").fill("16:00");
  await form.getByRole("button", { name: "Set homework" }).click();
  await expect(t.getByText("Homework set.")).toBeVisible();
  await expect(card(t, title)).toContainText("0 of 2 done");

  const anu = await signedIn(browser, "student.anu", 390);
  await expect(card(anu.page, title)).toContainText("To do");
  await anu.page
    .getByRole("button", { name: "Mark as done: " + title })
    .click();
  await expect(anu.page.getByText("Marked as done.")).toBeVisible();
  await expect(card(anu.page, title)).toContainText("Done");
  await anu.page.screenshot({ path: test.info().outputPath("student.png") });
  expect(
    await anu.page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  const dev = await signedIn(browser, "student.dev");
  await expect(card(dev.page, title)).toContainText("To do");

  const kavi = await signedIn(browser, "parent.kavi");
  await expect(card(kavi.page, title)).toContainText("Done");
  await expect(kavi.page.getByRole("button", { name: /Mark as/ })).toHaveCount(
    0,
  );
  await kavi.page
    .getByLabel("Showing schoolwork for")
    .selectOption({ label: "Ila Sen — Grade 8 · Section B" });
  await expect(
    kavi.page.getByText("No homework has been set yet."),
  ).toBeVisible();

  await t.reload();
  await expect(card(t, title)).toContainText("1 of 2 done");
  await card(t, title).getByRole("button").click();
  const detail = t.getByRole("dialog", { name: title });
  await expect(detail.getByText("Anu Shah")).toBeVisible();
  await t.screenshot({ path: test.info().outputPath("teacher.png") });
  await detail.getByRole("button", { name: "Remove" }).click();
  await t.getByRole("button", { name: "Remove homework" }).click();
  await expect(t.getByText("Homework removed.")).toBeVisible();

  await anu.page.reload();
  await expect(anu.page.getByRole("heading", { level: 1 })).toContainText(
    "Homework",
  );
  await expect(card(anu.page, title)).toHaveCount(0);

  for (const s of [teacher, anu, dev, kavi]) await s.context.close();
});

for (const scheme of ["light", "dark"]) {
  test(
    "homework pages meet WCAG AA in " + scheme + " mode",
    async ({ browser }) => {
      test.setTimeout(60000);
      const teacher = await signedIn(browser, "teacher.mira");
      const t = teacher.page;
      await t.emulateMedia({ colorScheme: scheme });
      // Make sure there is something on screen to check.
      const headers = {
        Origin: "http://127.0.0.1:5189",
        "X-School-Request": "1",
      };
      const classId = (await (await t.request.get("/api/v1/dashboard")).json())
        .dashboard.classes[0].id;
      const made = await t.request.post("/api/v1/homework", {
        headers,
        data: {
          classId,
          subjectCode: "SCI",
          title: "Contrast check " + scheme,
          dueDate: schoolDate(3),
        },
      });
      expect(made.status()).toBe(201);
      await t.reload();
      await expect(card(t, "Contrast check " + scheme)).toBeVisible();
      expect((await axe(t)).violations, "teacher list").toEqual([]);
      await t.getByRole("button", { name: "Set homework" }).click();
      await expect(t.locator(".MuiDialog-container")).toHaveCSS("opacity", "1");
      expect((await axe(t)).violations, "form").toEqual([]);
      const student = await signedIn(browser, "student.anu");
      await student.page.emulateMedia({ colorScheme: scheme });
      await expect(
        card(student.page, "Contrast check " + scheme),
      ).toBeVisible();
      expect((await axe(student.page)).violations, "student list").toEqual([]);
      await teacher.context.close();
      await student.context.close();
    },
  );
}
