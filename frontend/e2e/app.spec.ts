/**
 * The way into the app: the loading screen, the signed-out landing page, authority and citizen sign-in,
 * the pages brought over from feature/infrapath-ui-redesign, and signing out.
 */
import { expect, test } from "@playwright/test";
import path from "node:path";

test("loading screen, sign-in and every page", async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // A fresh visit runs the start-up checks, then a signed-out visitor lands on the welcome page.
  await page.goto("/");
  const boot = page.getByRole("status", { name: "Starting InfraPath" });
  await expect(boot).toBeVisible();
  await expect(boot.getByText("Connect to the InfraPath server")).toBeVisible();
  await expect(boot.getByText(/jobs, scored in/)).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: path.join(import.meta.dirname, "..", "..", "docs", "screens", "redesign", "00-loading.png") });
  await expect(boot).toBeHidden({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/welcome$/);

  // Authority sign-in with the demo commissioner account lands on Today.
  await page.goto("/authority-login");
  await page.getByRole("button", { name: "Demo commissioner" }).click();
  await page.getByRole("button", { name: "Sign in to authority portal" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("heading", { name: /^Today, / })).toBeVisible();

  // The loading screen runs once per session, not on every page.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Priority briefing" })).toBeVisible();
  await expect(page.getByRole("status", { name: "Starting InfraPath" })).toHaveCount(0);

  for (const [path, heading] of [
    ["/decision", "Decision center"],
    ["/grievances", "Grievances"],
    ["/grievances/analytics", "Grievance analytics"],
    ["/emergency", "Emergency response"],
    ["/inspection", "Inspection lab"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }

  // Signing out returns to the welcome page and locks the staff pages again.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await page.goto("/planner");
  await expect(page).toHaveURL(/\/welcome$/);

  // Citizen sign-in opens the citizen portal; a citizen cannot open staff pages.
  await page.goto("/login");
  await page.getByRole("button", { name: "Use the demo citizen account" }).click();
  await page.locator("form").getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/citizen$/);
  await page.goto("/today");
  await expect(page).toHaveURL(/\/citizen$/);

  expect(errors).toEqual([]);
  await ctx.close();
});
