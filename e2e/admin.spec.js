import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { animationsDone } from "./settle.js";

const password = process.env.E2E_SEED_PASSWORD;
const axe = async (page) => {
  await animationsDone(page);
  return new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
};
async function signIn(page, email, secret = password) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(secret);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("admin adds a student and parent, then resets a password", async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  await signIn(page, "admin.office@example.invalid");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accounts");
  // Admins have no school pages and no notification bell.
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await expect(nav.getByRole("link")).toHaveText(["Accounts"]);
  await expect(page.getByRole("link", { name: /^Notifications/ })).toHaveCount(
    0,
  );
  const people = page.getByRole("list", { name: "People" });
  await expect(people.getByText("teacher.mira@example.invalid")).toBeVisible();

  // Search and filter.
  await page.getByLabel("Search by name or email").fill("leela");
  await expect(people.getByRole("listitem")).toHaveCount(1);
  await page.getByLabel("Search by name or email").fill("");
  await page.getByLabel("Show").selectOption("teacher");
  await expect(people.getByRole("listitem")).toHaveCount(2);
  await page.getByLabel("Show").selectOption("");

  // Add a student.
  await page.getByRole("button", { name: "Add person" }).click();
  const add = page.getByRole("dialog", { name: "Add a person" });
  await add.getByLabel("Full name").fill("Mani Ravi");
  await add.getByLabel("Email").fill("mani.ravi@example.com");
  await add.getByLabel("Class").selectOption("8B");
  await add.getByRole("button", { name: "Create account" }).click();
  const done = page.getByRole("dialog", { name: "Account created" });
  await expect(
    done.getByText("Mani Ravi can now sign in as a student (8B)."),
  ).toBeVisible();
  const studentPassword = await done
    .getByLabel("Temporary password")
    .textContent();
  expect(studentPassword).toHaveLength(16);
  await done.getByRole("button", { name: "Done" }).click();

  // Add their parent, choosing the child from the list.
  await page.getByRole("button", { name: "Add person" }).click();
  await add.getByLabel("Role").selectOption("parent");
  await add.getByLabel("Full name").fill("Ravi Kumar");
  await add.getByLabel("Email").fill("ravi.kumar@example.com");
  await add.getByLabel("Mani Ravi · 8B").check();
  await add.getByRole("button", { name: "Create account" }).click();
  await expect(
    done.getByText("Ravi Kumar can now sign in as a parent (Mani Ravi)."),
  ).toBeVisible();
  const parentPassword = await done
    .getByLabel("Temporary password")
    .textContent();
  await done.getByRole("button", { name: "Done" }).click();
  await expect(people.getByText("ravi.kumar@example.com")).toBeVisible();
  expect((await axe(page)).violations, "accounts page").toEqual([]);

  // The parent signs in and sees only Mani.
  const other = await browser.newContext();
  const parentPage = await other.newPage();
  await signIn(parentPage, "ravi.kumar@example.com", parentPassword);
  await expect(parentPage.getByRole("heading", { level: 1 })).toHaveText(
    "Overview",
  );
  await other.close();

  // Reset the student's password with a temporary one.
  await page
    .getByRole("button", { name: "Reset password for Mani Ravi" })
    .click();
  const reset = page.getByRole("dialog", { name: "Reset password" });
  await expect(
    reset.getByLabel("Make a temporary password that I give them"),
  ).toBeChecked();
  expect((await axe(page)).violations, "reset dialog").toEqual([]);
  await reset.getByRole("button", { name: "Make password" }).click();
  const ready = page.getByRole("dialog", { name: "New password ready" });
  const newPassword = await ready
    .getByLabel("Temporary password")
    .textContent();
  expect(newPassword).not.toBe(studentPassword);
  await ready.getByRole("button", { name: "Done" }).click();

  const third = await browser.newContext();
  const studentPage = await third.newPage();
  await signIn(studentPage, "mani.ravi@example.com", studentPassword);
  await expect(studentPage.getByRole("alert")).toBeVisible();
  await signIn(studentPage, "mani.ravi@example.com", newPassword);
  await expect(studentPage.getByRole("heading", { level: 1 })).toHaveText(
    "Overview",
  );
  await third.close();

  // Admin rows have no reset button.
  await expect(
    page.getByRole("button", { name: "Reset password for School Office" }),
  ).toHaveCount(0);
});

test("the accounts page works on a phone in dark mode", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
  });
  const page = await context.newPage();
  await signIn(page, "admin.office@example.invalid");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accounts");
  await expect(page.getByRole("list", { name: "People" })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await axe(page)).violations, "phone dark").toEqual([]);
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(
    page.getByRole("dialog", { name: "Add a person" }),
  ).toBeVisible();
  expect((await axe(page)).violations, "add dialog").toEqual([]);
  await context.close();
});

test("other roles can't open the admin API", async ({ page }) => {
  await signIn(page, "teacher.mira@example.invalid");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Overview");
  const status = await page.evaluate(async () => {
    const r = await fetch("/api/v1/admin/accounts", { credentials: "include" });
    return r.status;
  });
  expect(status).toBe(403);
});

// Regression: a global stylesheet rule once collapsed every MUI text field.
test("text fields keep their full height", async ({ page }) => {
  await page.goto("/login");
  for (const label of ["Email", "Password"]) {
    const box = await page
      .getByLabel(label, { exact: true })
      .locator("..")
      .boundingBox();
    expect(box.height, label).toBeGreaterThanOrEqual(48);
  }
  await signIn(page, "admin.office@example.invalid");
  const search = await page
    .getByLabel("Search by name or email")
    .locator("..")
    .boundingBox();
  expect(search.height).toBeGreaterThanOrEqual(36);
});
