/**
 * F3 (risk score, "Why this, why now") and F6 (monsoon trigger, cost of delay), end to end.
 * Writes screenshots to /docs/screens/f3_f6. Needs the backend (8000) and frontend (5173) running.
 */
import { signIn } from "./session";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS = path.join(import.meta.dirname, "..", "..", "docs", "screens", "f3_f6");
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

async function mapIdle(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as any).__map;
    return m && m.getSource("assets") && m.loaded();
  }, null, { timeout: 12_000 }).catch(() => {});
  await page.waitForTimeout(600);
}

test.beforeAll(async ({ request }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  expect((await request.post("/api/demo/reset")).ok()).toBeTruthy();
  // start from the live (dry) forecast so the toggle is what turns the rain on
  expect((await request.post("/api/demo/rain", { data: { on: false } })).ok()).toBeTruthy();
});

test.afterAll(async ({ request }) => {
  await request.post("/api/demo/reset");
});

test("F3 and F6", async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signIn(ctx);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

  // Briefing, live forecast: all five types are in the queue and filterable
  await page.goto("/");
  const queue = page.getByRole("list", { name: "Maintenance queue, ranked" });
  const rows = queue.locator("button[data-row]");
  await expect(rows.first()).toBeVisible();
  const typeSelect = page.getByLabel("Asset type");
  for (const label of ["Roads", "Drains", "Streetlights", "Water lines", "Buildings"]) {
    await expect(typeSelect.locator("option", { hasText: new RegExp(`^${label} · \\d`) })).toBeEnabled();
  }
  const dryRank = Number(await rows.filter({ hasText: "D-14" }).first().locator("span.num").first().textContent());
  await mapIdle(page);
  await shot(page, "01-briefing-live-forecast");

  // Demo panel (D): simulate heavy rain
  await page.keyboard.press("d");
  await page.getByRole("dialog", { name: "Demo panel" }).getByLabel("Simulate heavy rain").check();
  const banner = page.getByRole("status").filter({ hasText: "Simulated forecast" });
  await expect(banner).toContainText("Simulated forecast");
  await expect(banner).toContainText(/41 mm (Mon|Tue|Wed|Thu|Fri|Sat|Sun)/); // the simulated forecast starts today
  await expect(banner).toContainText(/\d+ assets escalated \(\d+ drains, \d+ roads\)/);
  await expect(banner).toContainText("Rainfall forecast, not a flood prediction.");
  await expect(banner).toContainText("18 / 41 / 33");
  await expect(rows.nth(1)).toContainText("D-14"); // R-1890 holds rank 1 by the seeded OVR-0001
  await expect(rows.nth(1)).toContainText("rain");
  console.log(`D-14 rank ${dryRank} with the live forecast, computed rank 1 with simulated rain`);
  await page.keyboard.press("d");
  await page.waitForTimeout(400);
  await mapIdle(page);
  await shot(page, "02-simulated-rain-d14-first");

  // View escalated: every row carries the rain tag; no streetlights
  await banner.getByRole("button", { name: "View escalated" }).click();
  await expect(page.getByRole("button", { name: /^Escalated by rain/ })).toHaveAttribute("aria-pressed", "true");
  await expect(rows.filter({ hasNotText: "rain" })).toHaveCount(0);
  await expect(rows.filter({ hasText: "Streetlight" })).toHaveCount(0);
  await expect(rows.nth(1)).toContainText("D-14");
  await shot(page, "03-view-escalated");
  await banner.getByRole("button", { name: "Show full queue" }).click();

  // Type filter
  await typeSelect.selectOption("drain");
  await expect(rows.filter({ hasNotText: "Drain reach" })).toHaveCount(0);
  await shot(page, "04-filter-drains");
  await typeSelect.selectOption("");

  // D-14: headline index, formula line, sub-factors
  await rows.filter({ hasText: "D-14" }).first().click();
  const panel = page.getByRole("dialog", { name: /D-14.*why this, why now/ });
  await expect(panel).toContainText("/ 100");
  await expect(panel).toContainText("of a possible 100");
  await expect(panel).toContainText("Damage severity");
  await expect(panel).toContainText("Asset-type criticality");
  await expect(panel).toContainText("over the 25 mm threshold");
  await mapIdle(page);
  await shot(page, "05-d14-why-this-why-now");

  // Cost of delay: readouts, honesty label, slider to 15 and 30 days
  const slider = panel.locator("#delay");
  await slider.scrollIntoViewIfNeeded();
  await expect(panel).toContainText("Day 0, today");
  await expect(panel).toContainText("Day 15");
  await expect(panel).toContainText("Day 30");
  await expect(panel).toContainText("Projection uses a configurable risk-growth assumption, not a validated flood model.");
  const label = page.locator(".maplibregl-marker", { hasText: "D-14" });
  const before = await label.textContent();
  await slider.focus();
  await page.keyboard.press("Home");
  for (let i = 0; i < 15; i++) await page.keyboard.press("ArrowRight");
  await expect(panel).toContainText("If this job waits 15 days");
  await expect(label).not.toHaveText(before ?? "");
  await page.waitForTimeout(300);
  await shot(page, "06-d14-delay-15-days");
  for (let i = 0; i < 15; i++) await page.keyboard.press("ArrowRight");
  await expect(panel).toContainText("If this job waits 30 days");
  await page.waitForTimeout(300);
  await shot(page, "07-d14-delay-30-days");
  const readouts = await panel.getByLabel("Projected Priority index at fixed delays").locator("span.text-lg").allTextContents();
  const [d0, d15, d30] = readouts.map(Number);
  expect(d30).toBeGreaterThanOrEqual(d15);
  expect(d15).toBeGreaterThanOrEqual(d0);
  console.log(`D-14 index: day 0 ${d0}, day 15 ${d15}, day 30 ${d30}; map label ${before} -> ${await label.textContent()}`);
  await page.keyboard.press("Escape");

  // Cascade: a road raised by a blocked drain
  // the cascade note lives in the panel's PoF breakdown, not on the queue row
  const all = (await (await page.request.get("/api/queue?limit=2000")).json()).items;
  const raisedId = all.find((q: { cascade_from: string | null }) => q.cascade_from).asset_id;
  await page.goto(`/?asset=${raisedId}`);
  const rpanel = page.getByRole("dialog", { name: /Road segment/ });
  await expect(rpanel).toContainText(/Raised by blocked drain D-\d+/);
  await mapIdle(page);
  await shot(page, "08-cascade-road");
  await page.keyboard.press("Escape");

  // Policy: rain threshold is a versioned setting
  await page.getByRole("link", { name: "Policy & ledger" }).click();
  await expect(page.getByLabel("Heavy-rain threshold")).toBeVisible();
  await expect(page.getByText("25 mm/day", { exact: true })).toBeVisible();
  await page.getByLabel("Heavy-rain threshold").scrollIntoViewIfNeeded();
  await shot(page, "09-policy-rain-threshold");

  expect(errors).toEqual([]);
  await ctx.close();
});
