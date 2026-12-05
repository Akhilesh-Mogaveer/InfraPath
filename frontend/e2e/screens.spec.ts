/**
 * Screenshots of every screen, for before/after comparisons. SHOTS_DIR picks the folder under docs/screens
 * (default "after"). Staff screens at 1440×900, citizen screens at 390×844. Leaves the demo data reset.
 */
import { signIn } from "./session";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(import.meta.dirname, "..", "..", "docs", "screens", process.env.SHOTS_DIR ?? "after");

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForFunction(() => { const m = (window as any).__map; return !m || m.loaded(); }, null, { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(700);
}

test.beforeAll(async ({ request }) => {
  fs.mkdirSync(DIR, { recursive: true });
  expect((await request.post("/api/demo/reset")).ok()).toBeTruthy();
});
test.afterAll(async ({ request }) => { await request.post("/api/demo/reset"); });

test("every screen", async ({ browser, request }) => {
  test.setTimeout(180_000);
  const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signIn(desk);
  await desk.addInitScript(() => localStorage.setItem("infrapath.role", "commissioner"));
  const page = await desk.newPage();
  const shots: [string, string, string?][] = [
    ["01-today", "/today"],
    ["02-briefing", "/"],
    ["03-asset-panel", "/?asset=D-14"],
    ["04-escalated", "/?view=escalated"],
    ["05-work-package", "/planner"],
    ["06-equity", "/equity"],
    ["07-policy-weights", "/policy"],
    ["08-policy-history", "/policy?tab=history"],
    ["09-policy-ledger", "/policy?tab=ledger"],
    ["12-guide", "/guide"],
    ["13-intelligence", "/intelligence"],
    ["14-decision-center", "/decision"],
    ["15-grievances", "/grievances"],
    ["16-grievance-analytics", "/grievances/analytics"],
    ["17-emergency", "/emergency"],
    ["18-inspection-lab", "/inspection"],
    ["19-welcome", "/welcome"],
    ["20-authority-login", "/authority-login"],
    ["21-citizen-login", "/login"],
  ];
  for (const [name, url] of shots) {
    await page.goto(url);
    await settle(page);
    await page.screenshot({ path: path.join(DIR, `${name}.png`) });
  }
  await desk.close();

  const caseId = (await (await request.get("/api/assets/D-14")).json()).cases[0]?.id;
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await signIn(phone);
  await phone.addInitScript(() => localStorage.setItem("infrapath.role", "citizen"));
  const m = await phone.newPage();
  await m.goto("/report");
  await settle(m);
  await m.screenshot({ path: path.join(DIR, "10-citizen-report.png"), fullPage: true });
  if (caseId) {
    await m.goto(`/track/${caseId}`);
    await settle(m);
    await m.screenshot({ path: path.join(DIR, "11-citizen-track.png"), fullPage: true });
  }
  await phone.close();
});
