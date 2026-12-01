import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { animationsDone } from "./settle.js";

const password = process.env.E2E_SEED_PASSWORD;
// Seeded demo holidays; the journey avoids them so it runs on any day.
const holidays = ["2026-10-02", "2026-12-25", "2027-01-14", "2027-01-26"];

function markingDate() {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
  const today = fmt.format(new Date());
  return holidays.includes(today) ? null : today;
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
  await page.goto("/workspace/attendance");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Attendance",
  );
  return { context, page };
}

const axe = async (page) => {
  await animationsDone(page);
  return new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
};

test("teacher takes and corrects the register; families see it", async ({
  browser,
}) => {
  test.setTimeout(90000); // several accounts sign in
  const date = markingDate();
  test.skip(!date, "Today is a seeded school holiday.");

  const teacher = await signedIn(browser, "teacher.mira");
  const t = teacher.page;
  await t.getByLabel("Date").fill(date);
  await expect(t.getByText("Anu Shah")).toBeVisible();
  await t.getByRole("button", { name: "Mark everyone present" }).click();
  await t
    .getByRole("group", { name: "Attendance for Dev Roy" })
    .getByRole("button", { name: "Absent" })
    .click();
  await t.getByRole("button", { name: "Save attendance" }).click();
  await expect(t.getByText("Attendance saved.")).toBeVisible();
  await expect(t.getByText("All saved")).toBeVisible();

  // Correct Dev from Absent to Late with a reason.
  await t
    .getByRole("group", { name: "Attendance for Dev Roy" })
    .getByRole("button", { name: "Late" })
    .click();
  await t
    .getByLabel("Reason for correction (optional)")
    .fill("Arrived after roll call");
  await t.getByRole("button", { name: "Save attendance" }).click();
  await expect(t.getByText("Attendance corrected.")).toBeVisible();
  await t.screenshot({ path: test.info().outputPath("register.png") });

  await t.getByRole("button", { name: "Summary" }).click();
  await expect(t.getByRole("rowheader", { name: "Dev Roy" })).toBeVisible();

  const anu = await signedIn(browser, "student.anu", 390);
  await expect(anu.page.getByText("100%").first()).toBeVisible();
  await expect(
    anu.page.locator(".attendance-calendar .mark-present"),
  ).toHaveCount(1);
  expect(
    await anu.page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await anu.page.screenshot({ path: test.info().outputPath("student.png") });

  const dev = await signedIn(browser, "student.dev");
  await expect(dev.page.locator(".attendance-calendar .mark-late")).toHaveCount(
    1,
  );

  const kavi = await signedIn(browser, "parent.kavi");
  await expect(
    kavi.page.getByText("Anu Shah's attendance", { exact: false }),
  ).toBeVisible();
  await expect(
    kavi.page.locator(".attendance-calendar .mark-present"),
  ).toHaveCount(1);
  await kavi.page
    .getByLabel("Showing schoolwork for")
    .selectOption({ label: "Ila Sen — Grade 8 · Section B" });
  await expect(
    kavi.page.getByText("No attendance has been marked in this period yet."),
  ).toBeVisible();

  for (const s of [teacher, anu, dev, kavi]) await s.context.close();
});

for (const scheme of ["light", "dark"]) {
  test(
    "attendance pages meet WCAG AA in " + scheme + " mode",
    async ({ browser }) => {
      const teacher = await signedIn(browser, "teacher.mira");
      await teacher.page.emulateMedia({ colorScheme: scheme });
      await expect(teacher.page.getByText("Anu Shah")).toBeVisible();
      expect((await axe(teacher.page)).violations, "register").toEqual([]);
      await teacher.page.getByRole("button", { name: "Summary" }).click();
      await expect(teacher.page.getByRole("table")).toBeVisible();
      expect((await axe(teacher.page)).violations, "summary").toEqual([]);
      const student = await signedIn(browser, "student.anu");
      await student.page.emulateMedia({ colorScheme: scheme });
      await expect(student.page.getByText(/Attendance =/)).toBeVisible();
      expect((await axe(student.page)).violations, "student").toEqual([]);
      await teacher.context.close();
      await student.context.close();
    },
  );
}
