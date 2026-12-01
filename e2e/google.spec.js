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

test("connect sends the browser to Google with a safe, least-privilege request", async ({
  browser,
}) => {
  const { context, page } = await signedIn(browser, "student.anu");
  // Stand in for Google's consent page: nothing leaves the machine.
  let googleUrl;
  await page.route("https://accounts.google.com/**", (route) => {
    googleUrl = new URL(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<title>Google</title>",
    });
  });
  await page.goto("/workspace/profile");
  const section = page.getByRole("region", {
    name: "Google Calendar and Tasks",
  });
  await expect(section.getByText(/homework in Google Tasks/)).toBeVisible();
  await section.getByRole("button", { name: "Connect Google account" }).click();
  await expect(page).toHaveTitle("Google");
  const q = googleUrl.searchParams;
  expect(q.get("client_id")).toBe("e2e-client.apps.googleusercontent.com");
  expect(q.get("redirect_uri")).toBe(
    "http://127.0.0.1:4319/api/v1/google/callback",
  );
  expect(q.get("response_type")).toBe("code");
  expect(q.get("access_type")).toBe("offline");
  expect(q.get("code_challenge_method")).toBe("S256");
  expect(q.get("state")).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(q.get("scope").split(" ").sort()).toEqual([
    "email",
    "https://www.googleapis.com/auth/calendar.app.created",
    "https://www.googleapis.com/auth/tasks",
    "openid",
  ]);
  // The browser got the one-time OAuth cookie (HttpOnly, not readable by scripts).
  const cookies = await context.cookies();
  const oauth = cookies.find((c) => c.name === "osa_google_oauth");
  expect(oauth.httpOnly).toBe(true);
  expect(oauth.sameSite).toBe("Lax");

  // Coming back without finishing (a forged or stale return) is refused politely.
  await page.goto("/api/v1/google/callback?state=forged&code=abc");
  await expect(page).toHaveURL(/\/workspace\/profile$/);
  await expect(
    page.getByText(/took too long or was already used/),
  ).toBeVisible();
  await context.close();
});

test("parents are asked for Calendar only; teachers see no Google section", async ({
  browser,
}) => {
  const parent = await signedIn(browser, "parent.kavi");
  let scope;
  await parent.page.route("https://accounts.google.com/**", (route) => {
    scope = new URL(route.request().url()).searchParams.get("scope");
    return route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<title>Google</title>",
    });
  });
  await parent.page.goto("/workspace/profile");
  const section = parent.page.getByRole("region", { name: "Google Calendar" });
  await expect(
    section.getByText(/Nothing about marks or attendance is shared/),
  ).toBeVisible();
  await section.getByRole("button", { name: "Connect Google account" }).click();
  await expect(parent.page).toHaveTitle("Google");
  expect(scope).not.toContain("auth/tasks");
  await parent.context.close();

  const teacher = await signedIn(browser, "teacher.mira");
  await teacher.page.goto("/workspace/profile");
  await expect(
    teacher.page.getByRole("heading", { name: "Display preferences" }),
  ).toBeVisible();
  await expect(teacher.page.getByText(/Google Calendar/)).toHaveCount(0);
  await teacher.context.close();
});

for (const scheme of ["light", "dark"]) {
  test(
    "Google section meets WCAG AA in " + scheme + " mode",
    async ({ browser }) => {
      const { context, page } = await signedIn(browser, "student.dev", 390);
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/workspace/profile");
      await expect(
        page.getByRole("button", { name: "Connect Google account" }),
      ).toBeVisible();
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(result.violations).toEqual([]);
      await context.close();
    },
  );
}
