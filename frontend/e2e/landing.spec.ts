/**
 * The landing page's walkthrough follows a real case: the one the queue ranks first. Each step shows that
 * case's figures from the server, and the last step links to its public tracker. Screenshots go to
 * /docs/screens/landing.
 */
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS = path.join(import.meta.dirname, "..", "..", "docs", "screens", "landing");

test("the walkthrough plays one real case from report to repair", async ({ page, request }) => {
  test.setTimeout(90_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const queue = await (await request.get("/api/queue?limit=5")).json();
  const lead = queue.items.find((i: { case_id: string | null }) => i.case_id);
  const g = await (await request.get(`/api/ops/grievances/${lead.case_id}`)).json();

  await page.addInitScript(() => sessionStorage.setItem("infrapath.booted", "1"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/welcome");
  await page.getByRole("link", { name: "How it works" }).click();
  const walk = page.locator("#how-it-works");
  await expect(walk.getByText(`This is case ${g.id}`)).toBeVisible();
  const steps = walk.getByRole("list", { name: "Steps" }).getByRole("button");
  await expect(steps).toHaveCount(6);

  // It plays on its own while in view.
  await expect(walk.locator('[aria-current="step"]')).toContainText("Step 2", { timeout: 10_000 });
  await page.getByRole("button", { name: "Pause" }).click();

  await steps.nth(0).click();
  await expect(walk.getByText(g.reports.reduce((a: { at: string }, b: { at: string }) => (a.at < b.at ? a : b)).id)).toBeVisible();
  await steps.nth(1).click();
  await expect(walk.getByRole("img", { name: `${g.report_count} reports merged into case ${g.id}` })).toBeVisible();
  await steps.nth(2).click();
  await expect(walk.getByText("Priority index")).toBeVisible();
  await steps.nth(3).click();
  await expect(walk.getByText(lead.name).first()).toBeVisible();
  await steps.nth(4).click();
  await expect(walk.getByText(g.department)).toBeVisible();
  if (g.officer) await expect(walk.getByText(g.officer)).toBeVisible();
  await page.waitForTimeout(900);
  await walk.screenshot({ path: path.join(SHOTS, "walkthrough-assign.png") });
  await steps.nth(5).click();
  await walk.getByRole("link", { name: `Open the public tracker for ${g.id}` }).click();
  await expect(page).toHaveURL(new RegExp(`/track/${g.id}$`));
});

test("the landing page follows the redesign and its demonstrations respond", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("infrapath.booted", "1"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/welcome");
  await expect(page.getByRole("heading", { level: 1, name: "Building Safer Infrastructure Through Intelligence." })).toBeVisible();
  await expect(page.getByRole("img", { name: /INFRAPath/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Authority Portal" })).toHaveAttribute("href", "/authority-login");

  // Capability workbench: each tab swaps the demonstration
  await page.getByRole("link", { name: "Explore the Platform" }).click();
  const tabs = page.getByRole("tablist", { name: "Platform capabilities" }).getByRole("tab");
  await expect(tabs).toHaveCount(4);
  await tabs.nth(3).click();
  await expect(tabs.nth(3)).toHaveAttribute("aria-selected", "true");

  // Budget simulator: more money funds more tasks
  const funded = page.getByText("Tasks Funded").locator("..");
  const before = await funded.textContent();
  await page.locator("#landing-budget").fill("24");
  await expect(funded).not.toHaveText(before!);
  await expect(funded).toContainText("5 of 5");

  // Citizens can go straight to a complaint's status
  await page.getByRole("link", { name: "Check a complaint" }).click();
  await expect(page).toHaveURL(/\/status$/);
});
