import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Entrance animations start at partial opacity, which axe reads as low
// contrast; wait for the finite ones to finish before checking.
const settled = (page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );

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
  await page.goto("/workspace/sessions");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Classes & Sessions",
  );
  return { context, page };
}

async function listView(page) {
  await page.getByRole("button", { name: "List" }).click();
  await expect(page.getByRole("status")).toHaveCount(0);
}

test("teacher schedules and cancels; only the right families see it", async ({
  browser,
}) => {
  test.setTimeout(90000); // several accounts sign in
  const date = schoolDate(2);
  const lesson = /Science.*Plant cells/;

  const teacher = await signedIn(browser, "teacher.mira");
  const t = teacher.page;
  await t.getByRole("button", { name: "Schedule a class" }).click();
  const form = t.getByRole("dialog", { name: "Schedule a class" });
  await form
    .getByLabel("Class and subject")
    .selectOption({ label: "Grade 8 · Section A — Science" });
  await form.getByLabel("Date").fill(date);
  await form.getByLabel("Start time").fill("10:00");
  await form.getByLabel("Finish time").fill("10:40");
  await form.getByLabel("Topic").fill("Plant cells");
  await form.getByRole("button", { name: "Schedule class" }).click();
  await expect(t.getByText(/Class scheduled for/)).toBeVisible();
  await expect(t.getByRole("button", { name: lesson })).toBeVisible();

  // A clashing booking in the same class is explained, not saved.
  await t.getByRole("button", { name: "Schedule a class" }).click();
  await form.getByLabel("Date").fill(date);
  await form.getByLabel("Start time").fill("10:20");
  await form.getByLabel("Finish time").fill("11:00");
  await form.getByLabel("Topic").fill("Overlap");
  await form.getByRole("button", { name: "Schedule class" }).click();
  await expect(form.getByRole("alert")).toContainText(
    "clashes with another class",
  );
  await form.getByRole("button", { name: "Close" }).click();
  await t.screenshot({ path: test.info().outputPath("teacher-week.png") });

  const student = await signedIn(browser, "student.anu", 390);
  await listView(student.page);
  await expect(
    student.page.getByRole("button", { name: lesson }),
  ).toBeVisible();
  await student.page.screenshot({
    path: test.info().outputPath("student-list.png"),
  });
  expect(
    await student.page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  const parent = await signedIn(browser, "parent.kavi");
  await listView(parent.page);
  await expect(parent.page.getByRole("button", { name: lesson })).toBeVisible();
  await parent.page
    .getByLabel("Showing schoolwork for")
    .selectOption({ label: "Ila Sen — Grade 8 · Section B" });
  await expect(
    parent.page.getByText("No classes in these four weeks"),
  ).toBeVisible();

  const other = await signedIn(browser, "parent.leela");
  await listView(other.page);
  await expect(
    other.page.getByText("No classes in these four weeks"),
  ).toBeVisible();
  const ravi = await signedIn(browser, "teacher.ravi");
  await listView(ravi.page);
  await expect(ravi.page.getByRole("button", { name: lesson })).toHaveCount(0);

  // Cancel; the student then sees it labelled Cancelled.
  await t.getByRole("button", { name: lesson }).click();
  await t.getByRole("button", { name: "Cancel class" }).click();
  const confirm = t.getByRole("dialog", { name: "Cancel this class?" });
  await confirm.getByLabel("Reason (optional)").fill("Science fair");
  await confirm.getByRole("button", { name: "Cancel class" }).click();
  await expect(t.getByText("Class cancelled.")).toBeVisible();
  await student.page.reload();
  await listView(student.page);
  await expect(
    student.page.getByRole("button", { name: /Plant cells.*Cancelled/ }),
  ).toBeVisible();

  for (const s of [teacher, student, parent, other, ravi])
    await s.context.close();
});

for (const scheme of ["light", "dark"]) {
  test(
    "sessions page meets WCAG AA in " + scheme + " mode",
    async ({ browser }) => {
      const { context, page } = await signedIn(browser, "teacher.mira");
      await page.emulateMedia({ colorScheme: scheme });
      // Make sure scheduled and cancelled cards are on screen to be checked.
      const headers = {
        Origin: "http://127.0.0.1:5189",
        "X-School-Request": "1",
      };
      const start = scheme === "light" ? "07:00" : "07:30";
      const made = await page.request.post("/api/v1/sessions", {
        headers,
        data: {
          classId: (await (await page.request.get("/api/v1/dashboard")).json())
            .dashboard.classes[0].id,
          subjectCode: "MAT",
          date: schoolDate(1),
          startTime: start,
          endTime: scheme === "light" ? "07:20" : "07:50",
          topic: "Contrast check " + scheme,
          repeatWeeks: 1,
        },
      });
      expect(made.status()).toBe(201);
      const [, second] = (await made.json()).sessions;
      const cancelled = await page.request.post(
        "/api/v1/sessions/" + second.id + "/cancel",
        { headers, data: { version: 1 } },
      );
      expect(cancelled.status()).toBe(200);
      await page.reload();
      const axe = () =>
        new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
      for (const view of ["Week", "Month", "List"]) {
        await page.getByRole("button", { name: view, exact: true }).click();
        await expect(page.getByRole("status")).toHaveCount(0);
        await settled(page);
        const result = await axe();
        expect(result.violations, view).toEqual([]);
      }
      await page.getByRole("button", { name: "Schedule a class" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      // Let the dialog finish fading in so axe measures final colours.
      await expect(page.locator(".MuiDialog-container")).toHaveCSS(
        "opacity",
        "1",
      );
      expect((await axe()).violations, "form").toEqual([]);
      await context.close();
    },
  );
}
