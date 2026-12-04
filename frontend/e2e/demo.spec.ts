/**
 * The 3-minute demo script, end to end. Also writes the pitch screenshots to /docs/screens.
 * Needs the backend (port 8000) and frontend (port 5173) running: `npm run dev` at the repo root.
 */
import { signIn } from "./session";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS = path.join(import.meta.dirname, "..", "..", "docs", "screens");
const FIXTURE = path.join(import.meta.dirname, "fixtures", "blocked-drain.jpg");
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

async function mapIdle(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as any).__map;
    return m && m.getSource("assets") && m.loaded();
  }, null, { timeout: 12_000 }).catch(() => {}); // tiles may keep streaming; screenshots do not need every tile
  await page.waitForTimeout(600);
}

test.beforeAll(async ({ request }) => {
  const r = await request.post("/api/demo/reset");
  expect(r.ok()).toBeTruthy();
});

test("demo script", async ({ browser, request }) => {
  test.setTimeout(240_000);
  // 1. Briefing loads fast, in demo mode with the monsoon scenario on
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signIn(ctx);
  const page = await ctx.newPage();
  const errors = watchConsole(page);
  const t0 = Date.now();
  await page.goto("/");
  const queueList = page.getByRole("list", { name: "Maintenance queue, ranked" });
  await expect(queueList.locator("li").first()).toBeVisible();
  const loadMs = Date.now() - t0;
  console.log(`Briefing queue visible in ${loadMs} ms`);
  expect(loadMs).toBeLessThan(5000);
  await expect(page.getByRole("status").filter({ hasText: "Simulated forecast" })).toBeVisible();
  const rows = queueList.locator("button[data-row]");
  await expect(rows.nth(1)).toContainText("D-14"); // R-1890 holds rank 1 by the seeded OVR-0001
  await mapIdle(page);
  await shot(page, "01-briefing");

  // 2. Citizen report at Pumpwell, mobile
  const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await signIn(mob);
  const cp = await mob.newPage();
  const cerr = watchConsole(cp);
  await cp.goto("/report");
  await expect(cp.getByRole("heading", { name: "Report a problem" })).toBeVisible();
  await cp.waitForTimeout(1500);
  await shot(cp, "06-citizen-report");
  await cp.getByRole("button", { name: "Use sample photo" }).click();
  await expect(cp.getByAltText("Your photo of the problem")).toBeVisible();
  await cp.getByText("Drain blockage", { exact: true }).click();
  await cp.getByRole("button", { name: "Send report" }).click();
  await expect(cp.getByRole("heading", { name: /Joined case C-\d+ on drain reach D-14/ })).toBeVisible();
  await expect(cp.getByText("Why it is ranked here")).toBeVisible();
  await shot(cp, "07-citizen-result");
  await cp.getByRole("link", { name: /Track case/ }).click();
  await expect(cp.getByText("Why it is ranked here")).toBeVisible();
  await cp.waitForTimeout(1200);
  await shot(cp, "08-citizen-track");
  expect(await cp.getByText(/rp-\d|dev-\d|demo-citizen/).count()).toBe(0); // no reporter identity
  await mob.close();

  // citizen report form on a desktop: two columns
  const desk = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await desk.goto("/report");
  await expect(desk.getByRole("heading", { name: "Report a problem" })).toBeVisible();
  await desk.waitForTimeout(1500);
  await shot(desk, "10-citizen-report-desktop");
  await desk.close();

  // 3. Open the top item: Why this, why now. The queue stays in view beside the panel.
  await page.reload();
  await rows.first().click();
  await expect(page.getByRole("dialog").getByText("Why this, why now")).toBeVisible();
  await expect(rows.nth(3)).toBeInViewport();
  await page.waitForTimeout(1300);
  await shot(page, "02-asset-panel");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // keyboard: arrow down + Enter opens the second row
  await rows.first().focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  // 4. Rain: off, the Kottara road leads; on, D-14 tops the computed order (2nd in the final order, behind OVR-0001)
  await page.keyboard.press("d");
  await page.getByLabel("Simulate heavy rain").uncheck();
  await expect(page.getByRole("status").filter({ hasText: "Simulated forecast" })).toHaveCount(0);
  await expect(rows.first()).not.toContainText("D-14");
  await page.getByLabel("Simulate heavy rain").check();
  await expect(page.getByRole("status").filter({ hasText: "Simulated forecast" })).toBeVisible();
  await expect(rows.nth(1)).toContainText("D-14");
  await page.keyboard.press("d");
  await rows.nth(1).click();
  const slider = page.locator("#delay");
  await expect(slider).toBeVisible();
  await slider.focus();
  for (let i = 0; i < 15; i++) await page.keyboard.press("ArrowRight");
  await expect(page.getByText(/If this job waits 15 days/)).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Severe").first()).toBeVisible();
  await page.getByRole("dialog").locator("svg[role=img]").scrollIntoViewIfNeeded();
  await mapIdle(page);
  await shot(page, "03-rain-delay-simulator");
  await page.keyboard.press("Escape");

  // 5. Equity: Kudroli is silent
  await page.getByRole("link", { name: "Equity" }).click();
  await expect(page.getByText(/Kudroli, Q 1\.00/)).toBeVisible();
  await mapIdle(page);
  await shot(page, "04-equity");

  // 6. Planner: ₹15 lakh, 4 crews, 7 days, at most 40 % in any one zone
  await page.getByRole("link", { name: "Work package" }).click();
  await page.getByLabel("Budget").fill("15");
  await page.getByLabel("Crews").fill("4");
  await page.getByLabel("Working days").fill("7");
  await page.getByLabel("Most any one zone can take").fill("40");
  await page.getByRole("button", { name: "Compute package" }).click();
  await expect(page.getByText(/more risk removed than funding complaints/)).toBeVisible();
  const mult = await page.getByTestId("multiplier").innerText();
  console.log(`Multiplier vs FCFS: ${mult}`);
  expect(parseFloat(mult)).toBeGreaterThan(1);
  const share = await page.getByText(/Largest zone share/).innerText();
  console.log(share);
  expect(Number(share.match(/(\d+) % of the budget/)![1])).toBeLessThanOrEqual(40);
  await expect(page.getByRole("columnheader", { name: "Queue rank" })).toBeVisible();
  await mapIdle(page);
  await shot(page, "05-planner");
  const pdfHref = await page.getByRole("link", { name: "Export justification PDF" }).getAttribute("href");

  // 7. Override with a reason
  await page.getByRole("link", { name: "Briefing" }).click();
  await page.getByRole("button", { name: /^Show more jobs/ }).click();
  await rows.nth(9).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("button", { name: "Override rank", exact: true }).click();
  await dlg.getByLabel("New rank").fill("2");
  await dlg.getByLabel("Reason, recorded in the ledger").fill("short");
  await dlg.getByRole("button", { name: "Record override" }).click();
  await expect(dlg.getByText(/more characters needed/)).toBeVisible();
  await dlg.getByLabel("Reason, recorded in the ledger").fill("Access road for the school reopening on Monday");
  await dlg.getByLabel("Approver").selectOption("Executive Engineer");
  await dlg.getByRole("button", { name: "Record override" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Audit record OVR-\d{4} created\./ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rows.nth(1).getByText(/Overridden/)).toBeVisible();
  await page.getByRole("link", { name: "Policy & ledger" }).click();
  await page.getByRole("tab", { name: /Override ledger/ }).click();
  const ledger = page.locator("table").last();
  await expect(ledger.getByText("“Access road for the school reopening on Monday”")).toBeVisible();
  await expect(ledger.getByText("“Moved up for the Dasara procession route on Saturday”")).toBeVisible();
  // live preview before saving
  await page.getByRole("tab", { name: "Weights" }).click();
  await page.getByLabel("Equity", { exact: true }).focus();
  await page.keyboard.press("Home");
  await expect(page.getByText(/jobs? change rank/)).toBeVisible();
  await shot(page, "09-policy-ledger");
  await page.getByRole("button", { name: "Discard changes" }).click();

  // 8. Justification PDF
  const pdf = await request.get(pdfHref!);
  expect(pdf.ok()).toBeTruthy();
  const body = await pdf.body();
  expect(body.subarray(0, 4).toString()).toBe("%PDF");
  fs.writeFileSync(path.join(SHOTS, "..", "justification-sample.pdf"), body);

  // 9. Reset from the demo panel in under 3 s: back to the one seeded override
  await page.keyboard.press("d");
  const r0 = Date.now();
  await page.getByRole("button", { name: "Reset demo data" }).click();
  await expect(page.getByText(/Demo data restored in/)).toBeVisible();
  const resetMs = Date.now() - r0;
  console.log(`Reset round-trip ${resetMs} ms`);
  expect(resetMs).toBeLessThan(3000);
  await page.keyboard.press("d");
  await page.getByRole("tab", { name: /Override ledger/ }).click();
  await expect(ledger.getByText("“Access road for the school reopening on Monday”")).toHaveCount(0);
  await expect(ledger.getByText("“Moved up for the Dasara procession route on Saturday”")).toBeVisible();

  expect(errors, `console errors: ${errors.join("\n")}`).toEqual([]);
  expect(cerr, `citizen console errors: ${cerr.join("\n")}`).toEqual([]);
  await ctx.close();
});
