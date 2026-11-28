import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

for (const mode of ["light", "dark"]) {
  test(
    mode + " layout accessibility on phone and desktop",
    async ({ page }) => {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      const check = async () => {
        const result = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(
          result.violations.map((v) => ({
            id: v.id,
            targets: v.nodes.map((n) => n.target),
          })),
        ).toEqual([]);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      };
      await page.setViewportSize({ width: 1280, height: 820 });
      await page.goto("/preview/teacher/overview");
      await expect(
        page.getByRole("heading", { name: "Teaching planner" }),
      ).toBeVisible();
      await check();
      await page.setViewportSize({ width: 320, height: 780 });
      await page.goto("/");
      await expect(page.getByRole("status")).toHaveText(
        "Connected to the school database.",
      );
      await check();
      await page.goto("/preview/parent/profile");
      await expect(
        page.getByLabel("Appearance", { exact: true }),
      ).toBeVisible();
      await check();
      await page.getByRole("button", { name: "More" }).click();
      await expect(page.getByRole("dialog", { name: "More" })).toBeVisible();
      await check();
    },
  );
}
