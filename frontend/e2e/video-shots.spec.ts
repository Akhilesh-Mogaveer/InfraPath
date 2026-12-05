/**
 * Full-HD stills of the main screens, for the demo video. Written to /docs/screens/video.
 * Run against a running app: BASE_URL=http://localhost:5174 npx playwright test e2e/video-shots.spec.ts
 */
import { type Page, expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { signIn } from "./session";

const OUT = path.join(import.meta.dirname, "..", "..", "docs", "screens", "video");
test.use({ viewport: { width: 1920, height: 1080 } });
test.beforeAll(() => fs.mkdirSync(OUT, { recursive: true }));

const shot = async (page: Page, name: string, wait = 2500) => {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
};

test("public pages", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => sessionStorage.setItem("infrapath.booted", "1"));
  await page.goto("/welcome");
  await shot(page, "01-landing");
  await page.goto("/status/C-0035");
  await expect(page.getByTestId("complaint-status")).toBeVisible({ timeout: 20_000 });
  await shot(page, "13-public-status-fixed");
});

test("citizen pages", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page.context(), "citizen");
  await page.goto("/citizen");
  await shot(page, "02-citizen-portal");
  await page.goto("/citizen/report");
  await shot(page, "03-citizen-report");
  await page.goto("/citizen/reports");
  await shot(page, "04-citizen-my-reports");
});

test("staff pages", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page.context(), "commissioner");
  await page.goto("/today");
  await shot(page, "05-commissioner-today");
  await page.goto("/");
  await shot(page, "06-briefing-ranked-queue", 4000);
  await page.getByText("D-14", { exact: false }).first().click().catch(() => {});
  await shot(page, "07-why-this-why-now", 3000);
  await page.goto("/equity");
  await shot(page, "08-equity-silent-wards", 4000);
  await page.goto("/planner");
  await shot(page, "09-work-package", 5000);
  await page.goto("/policy");
  await shot(page, "10-policy-and-ledger");
  await page.goto("/grievances/C-0001");
  await shot(page, "11-grievance-detail");
  await page.goto("/verification");
  await shot(page, "12-work-verification", 3000);
  await page.goto("/decision");
  await shot(page, "14-decision-center", 3000);
});

test("demo mode", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => sessionStorage.setItem("infrapath.booted", "1"));
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Demo mode" }).click();
  await expect(page).toHaveURL(/\/citizen\/reports\/C-\d+$/, { timeout: 30_000 });
  await shot(page, "15-demo-mode-running", 2500);
  await page.getByRole("region", { name: "Demo mode" }).getByRole("button", { name: "Stop the demo" }).click();
});
