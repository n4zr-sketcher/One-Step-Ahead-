import { expect, test } from "@playwright/test";

const roleMenus = {
  teacher: "Homework",
  student: "My Homework",
  parent: "Child's Homework",
};
for (const [role, homework] of Object.entries(roleMenus)) {
  for (const width of [390, 1280]) {
    test(role + " navigation at " + width + "px", async ({ page }) => {
      await page.setViewportSize({ width, height: 840 });
      await page.goto("/");
      await page
        .getByRole("link", { name: new RegExp("^" + role, "i") })
        .click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Overview",
      );
      const mobile = width < 800;
      const nav = page.getByRole("navigation", {
        name: mobile ? "Mobile navigation" : "Workspace navigation",
        exact: true,
      });
      await expect(nav).toBeVisible();
      await page.screenshot({ path: test.info().outputPath("overview.png") });
      const more = nav.getByRole("button", { name: "More" });
      const destinations = [
        "Classes & Sessions",
        homework,
        "Attendance",
        "Marks & Results",
        "Messages",
        ...(role === "parent" ? [] : ["AI Assistant"]),
        "My Profile",
        "Overview",
      ];
      for (const label of destinations) {
        const inDrawer =
          mobile &&
          !["Overview", "Classes & Sessions", homework].includes(label);
        if (inDrawer) await more.click();
        const menu = inDrawer
          ? page.getByRole("dialog", { name: "More" })
          : mobile
            ? nav
            : page.locator(".sidebar");
        if (role === "parent")
          await expect(
            menu.getByRole("link", { name: "AI Assistant" }),
          ).toHaveCount(0);
        await menu.getByRole("link", { name: label, exact: true }).click();
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(label);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      await page
        .getByRole("link", { name: "Notifications", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Notification inbox" }),
      ).toBeVisible();
      if (mobile) await more.click();
      await page.getByRole("button", { name: "Logout", exact: true }).click();
      await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      if (mobile) await more.click();
      await page.getByRole("button", { name: "Logout", exact: true }).click();
      await page.getByRole("button", { name: "Leave preview" }).click();
      await expect(
        page.getByRole("heading", { name: "School workspace" }),
      ).toBeVisible();
    });
  }
}
test("tablet drawer supports keyboard access, Escape and focus return", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 960 });
  await page.goto("/preview/teacher/overview");
  const more = page.getByRole("button", { name: "More" });
  await more.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("dialog", { name: "More" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(menu.getByRole("button", { name: "Close menu" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(menu.getByRole("link", { name: "Attendance" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Attendance", exact: true }),
  ).toBeVisible();
});
test("light, dark and system preferences persist and undo above mobile navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 820 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/preview/student/profile");
  const select = page.getByLabel("Appearance", { exact: true });
  const bg = () =>
    page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor);
  const light = await bg();
  await select.selectOption("dark");
  await expect.poll(bg).not.toBe(light);
  const dark = await bg();
  const notice = page.getByRole("button", { name: "Undo" });
  const navBox = await page
    .getByRole("navigation", { name: "Mobile navigation" })
    .boundingBox();
  // The notice slides up into place; check where it settles.
  await expect
    .poll(async () => {
      const box = await notice.boundingBox();
      return box.y + box.height;
    })
    .toBeLessThan(navBox.y);
  await notice.click();
  await expect(select).toHaveValue("system");
  await expect.poll(bg).toBe(light);
  await select.selectOption("dark");
  await page.reload();
  await expect(select).toHaveValue("dark");
  await expect.poll(bg).toBe(dark);
  await page.screenshot({ path: test.info().outputPath("dark-profile.png") });
  await select.selectOption("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(bg).toBe(light);
  await select.selectOption("system");
  await expect.poll(bg).toBe(dark);
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(bg).toBe(light);
});
test("calendar month browsing and unavailable preview paths", async ({
  page,
}) => {
  await page.goto("/preview/parent/overview");
  const calendar = page.getByRole("region", { name: "School calendar" });
  const month = await calendar.getByRole("heading").innerText();
  await expect(calendar.locator('[aria-current="date"]')).toHaveCount(1);
  await calendar.getByRole("button", { name: "Next month" }).click();
  await expect(calendar.getByRole("heading")).not.toHaveText(month);
  await calendar.getByRole("button", { name: "Previous month" }).click();
  await expect(calendar.getByRole("heading")).toHaveText(month);
  for (const path of [
    "/preview/parent/assistant",
    "/preview/unknown/overview",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Page unavailable",
    );
  }
});
