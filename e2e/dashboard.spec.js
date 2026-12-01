import { expect, test } from "@playwright/test";

const password = process.env.E2E_SEED_PASSWORD;

async function signIn(page, alias) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(alias + "@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Overview");
}

for (const width of [390, 1280]) {
  test(
    "teacher overview shows only the assigned class at " + width + "px",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 840 });
      await signIn(page, "teacher.mira");
      await expect(
        page.getByRole("heading", { name: "Grade 8 · Section A" }),
      ).toBeVisible();
      await expect(page.getByText("2 students")).toBeVisible();
      await expect(page.getByText("Section B")).toHaveCount(0);
      await expect(
        page.getByRole("link", { name: /Attendance/ }).first(),
      ).toBeVisible();
      await page.screenshot({ path: test.info().outputPath("teacher.png") });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    },
  );
}

test("student overview lists own subjects and teachers", async ({ page }) => {
  await signIn(page, "student.anu");
  await expect(
    page.getByRole("heading", { name: "My subjects" }),
  ).toBeVisible();
  await expect(page.getByText("Teacher: Mira Shah")).toHaveCount(2);
  await expect(page.getByText("Teacher not assigned yet")).toHaveCount(3);
});

test("parent switches between linked children only", async ({ page }) => {
  await signIn(page, "parent.kavi");
  await expect(
    page.getByRole("heading", { name: "Anu Shah's subjects" }),
  ).toBeVisible();
  const switcher = page.getByLabel("Showing schoolwork for");
  await expect(switcher.locator("option")).toHaveCount(2);
  await switcher.selectOption({ label: "Ila Sen — Grade 8 · Section B" });
  await expect(
    page.getByRole("heading", { name: "Ila Sen's subjects" }),
  ).toBeVisible();
  await expect(page.getByText("Teacher: Ravi Das")).toHaveCount(3);
  await expect(page.getByText("Tej Das")).toHaveCount(0);
});
