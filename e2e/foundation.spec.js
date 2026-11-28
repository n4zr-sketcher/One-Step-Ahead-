import { test, expect } from "@playwright/test";

for (const width of [390, 1280]) {
  test(
    "school workspace connects at " + width + " pixels",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 820 });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("/");
      await expect(
        page.getByRole("img", { name: "One Step Ahead" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "School workspace" }),
      ).toBeVisible();
      await expect(page.getByRole("status")).toHaveText(
        "Connected to the school database.",
      );
      const button = page.getByRole("button", { name: "Check connection" });
      await page.screenshot({ path: test.info().outputPath("workspace.png") });
      await page.getByRole("link", { name: /^Parent/ }).focus();
      await page.keyboard.press("Tab");
      await expect(button).toBeFocused();
      const checked = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/v1/ready") && response.status() === 200,
      );
      await page.keyboard.press("Enter");
      await checked;
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      expect(errors).toEqual([]);
    },
  );
}
