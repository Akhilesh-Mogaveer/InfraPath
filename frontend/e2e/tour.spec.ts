/**
 * Demo mode: one click on the landing page plays a complaint from a resident's report to a verified repair,
 * with the real endpoints and the demo accounts, and puts the visitor back where they were.
 * Screenshots go to /docs/screens/demo-mode.
 */
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS = path.join(import.meta.dirname, "..", "..", "docs", "screens", "demo-mode");

test.afterAll(async ({ request }) => { await request.post("/api/demo/reset"); });

test("demo mode plays one complaint from report to verified repair on its own", async ({ page }) => {
  test.setTimeout(180_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.addInitScript(() => sessionStorage.setItem("infrapath.booted", "1"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Demo mode" }).click();

  const panel = page.getByRole("region", { name: "Demo mode" });
  const step = async (n: number, title: string, url: RegExp, shot: string) => {
    await expect(panel.getByText(`Step ${n} of 8`)).toBeVisible({ timeout: 30_000 });
    await expect(panel.getByRole("heading", { name: title })).toBeVisible();
    await expect(page).toHaveURL(url, { timeout: 15_000 });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(SHOTS, `${shot}.png`) });
  };
  await step(1, "A resident reports a pothole", /\/citizen\/reports\/C-\d+$/, "01-resident-reports");
  const caseId = page.url().split("/").pop()!;
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Pothole");
  await step(2, "It becomes a case and is ranked", new RegExp(`/grievances/${caseId}$`), "02-case-ranked");
  await step(3, "The engineer checks it", /grievances/, "03-under-review");
  await step(4, "An officer is named", /grievances/, "04-officer-named");
  await step(5, "Work starts", /grievances/, "05-work-starts");
  await step(6, "The officer sends proof of work", /grievances/, "06-proof-sent");
  await expect(page.getByText(`PF-${caseId}-1`).first()).toBeVisible();
  await step(7, "Someone else verifies it", new RegExp(`/verification\\?proof=PF-${caseId}-1$`), "07-verified");
  await step(8, "The resident sees it fixed", /\/status\/RP-\d+$/, "08-resident-sees-fixed");
  const card = page.getByTestId("complaint-status");
  await expect(card.getByText(/^Fixed\. The proof of work was checked/)).toBeVisible();
  await expect(card.getByRole("img", { name: "Finished work, photo 2" })).toBeVisible();

  await expect(panel.getByRole("heading", { name: "From report to verified repair" })).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: path.join(SHOTS, "09-finished.png") });
  // Closing puts the visitor back as they were: signed out, on the landing page
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(panel).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("infrapath.session.v1"))).toBeNull();
});

test("demo mode can be paused and stopped from a staff page, keeping the staff session", async ({ page }) => {
  test.setTimeout(60_000);
  const { signIn } = await import("./session");
  await signIn(page.context(), "commissioner");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/verification");
  await page.getByRole("button", { name: /Demo mode/ }).click();
  const panel = page.getByRole("region", { name: "Demo mode" });
  await expect(page).toHaveURL(/\/citizen\//, { timeout: 15_000 });
  await panel.getByRole("button", { name: "Pause" }).click();
  await expect(panel.getByRole("button", { name: "Resume" })).toBeVisible();
  await panel.getByRole("button", { name: "Stop the demo" }).click();
  await expect(page).toHaveURL(/\/verification$/);
  await expect(page.getByRole("heading", { level: 1, name: "Work verification" })).toBeVisible();
});
