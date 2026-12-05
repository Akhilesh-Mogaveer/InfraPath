/**
 * F7 (override ledger, council justification PDF) and F5 (work package), end to end.
 * Writes screenshots and the exported PDF to /docs/screens/f7. Needs the backend and frontend running.
 */
import { signIn } from "./session";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS = path.join(import.meta.dirname, "..", "..", "docs", "screens", "f7");
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
const REASON = "Pumpwell junction floods first every monsoon";

test.beforeAll(async ({ request }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  expect((await request.post("/api/demo/reset")).ok()).toBeTruthy();
});

test.afterAll(async ({ request }) => {
  await request.post("/api/demo/reset");
});

test("F7 override ledger and F5 package", async ({ browser, request }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await signIn(ctx);
  await ctx.addInitScript(() => localStorage.setItem("infrapath.role", "engineer"));
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

  // Seeded ledger: exactly one entry, R-1890 moved for Dasara
  const seeded = (await (await request.get("/api/overrides")).json()).items;
  expect(seeded).toHaveLength(1);
  expect(seeded[0]).toMatchObject({ override_id: "OVR-0001", asset_id: "R-1890", original_rank: 2, new_rank: 1, approver: "Commissioner" });

  // Open D-14 from the queue
  await page.goto("/");
  const queue = page.getByRole("list", { name: "Maintenance queue, ranked" });
  const rows = queue.locator("button[data-row]");
  await expect(rows.first()).toBeVisible();
  await rows.filter({ hasText: "D-14" }).first().click();
  const panel = page.getByRole("dialog", { name: /D-14/ });
  await panel.getByRole("button", { name: "Override rank", exact: true }).click();
  const form = panel.getByRole("form", { name: "Override rank of D-14" });
  await form.scrollIntoViewIfNeeded();
  await expect(form).toContainText("Current rank");
  await expect(form).toContainText(/Priority index\s*\d+\s*(Low|Moderate|Elevated|High|Severe)/);

  // Client validation: nothing is sent without a reason and an approver
  await form.getByLabel("New rank").fill("1");
  await form.getByRole("button", { name: "Record override" }).click();
  await expect(form).toContainText("more characters needed");
  await expect(form).toContainText("Choose who approves this change.");
  await form.getByLabel("Reason, recorded in the ledger").fill(REASON);
  await form.getByLabel("Approver").selectOption("Commissioner");
  await shot(page, "01-override-form");
  await form.getByRole("button", { name: "Record override" }).click();

  // Toast with the audit id, queue re-rendered, tag shows the ledger entry
  await expect(page.getByRole("status").filter({ hasText: "Audit record OVR-0002 created." })).toBeVisible();
  await expect(rows.first()).toContainText("D-14");
  const tag = rows.first().getByText(/Overridden/);
  await expect(tag).toBeVisible();
  await tag.focus();
  const tip = rows.first().getByRole("tooltip");
  await expect(tip).toBeVisible();
  await expect(tip).toContainText(REASON);
  await expect(tip).toContainText("Approved by Commissioner");
  await expect(tip).toContainText("OVR-0002");
  await shot(page, "02-queue-overridden-tag");
  await page.keyboard.press("Escape");

  // Queue API: score untouched, ranks exposed separately
  const q = (await (await request.get("/api/queue?limit=3")).json()).items;
  expect(q[0]).toMatchObject({ asset_id: "D-14", final_rank: 1 });
  expect(q[0].computed_rank).toBeGreaterThanOrEqual(1);

  // Citizen view never shows the override action (citizens get the report screen, not the queue)
  await page.getByRole("radio", { name: "Citizen" }).click();
  await expect(page).toHaveURL(/\/report/);
  await expect(page.getByText(/Override/)).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem("infrapath.role", "engineer"));
  await page.goto("/");

  // Policy & ledger: integrity line, newest first, filters
  await page.getByRole("link", { name: "Policy & ledger" }).click();
  await page.getByRole("tab", { name: /Override ledger/ }).click();
  await expect(page.getByTestId("ledger-check")).toHaveText("Ledger intact · 2 entries verified");
  const ledger = page.getByRole("table", { name: "Override ledger, newest first" });
  const entries = ledger.locator("tr[data-ledger]");
  await expect(entries).toHaveCount(2);
  await expect(entries.first()).toHaveAttribute("data-ledger", "OVR-0002");
  await expect(entries.first()).toContainText(REASON);
  await expect(entries.nth(1)).toContainText("Moved up for the Dasara procession route on Saturday");
  await page.getByTestId("ledger-check").scrollIntoViewIfNeeded();
  await shot(page, "03-ledger");
  await page.getByLabel("Approver", { exact: true }).selectOption("Commissioner");
  await page.getByLabel("Asset", { exact: true }).fill("R-1890");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toHaveAttribute("data-ledger", "OVR-0001");
  await page.getByLabel("Asset", { exact: true }).fill("");
  const csv = await request.get("/api/overrides/export.csv");
  expect(csv.ok()).toBeTruthy();
  expect((await csv.text()).split("\n").filter(Boolean)).toHaveLength(3);

  // Work package: ₹15 lakh, 4 crews, 7 days; D-14 is must-include by override
  await page.getByRole("link", { name: "Work package" }).click();
  await page.getByLabel("Budget").fill("15");
  await page.getByLabel("Crews").fill("4");
  await page.getByLabel("Working days").fill("7");
  await page.getByRole("button", { name: "Compute package" }).click();
  await expect(page.getByTestId("solver")).toContainText(/Solved by .* in \d+\.\d\d s/);
  const pkgRows = page.getByRole("region", { name: "Selected jobs" }).locator("tbody tr");
  const d14 = pkgRows.filter({ hasText: "D-14" });
  await expect(d14).toContainText("Included by override OVR-0002");
  await expect(d14.getByRole("button", { name: "Override rank of D-14" })).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, "04-planner-included-by-override");

  // The row action opens the same form, linked to this package
  await pkgRows.nth(2).getByRole("button", { name: /^Override rank of/ }).click();
  const dlg = page.getByRole("dialog", { name: "Override rank" });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByLabel(/Affected work package/)).toHaveValue(/PK-\d{4}/);
  await shot(page, "05-planner-override-dialog");
  await dlg.getByRole("button", { name: "Close" }).click();

  // Export the council justification PDF
  const href = await page.getByRole("link", { name: "Export justification PDF" }).getAttribute("href");
  const pdf = await request.get(href!);
  expect(pdf.ok()).toBeTruthy();
  const bytes = await pdf.body();
  expect(bytes.subarray(0, 4).toString()).toBe("%PDF");
  fs.writeFileSync(path.join(SHOTS, "justification.pdf"), bytes);
  const summary = await request.get(`${href}&variant=summary`);
  fs.writeFileSync(path.join(SHOTS, "justification-summary.pdf"), await summary.body());

  // Commissioner home: the package waits for sign-off, new overrides wait for review
  await page.evaluate(() => localStorage.removeItem("infrapath.reviewedOverride"));
  await page.getByRole("radio", { name: "Commissioner" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("heading", { name: /^Today, / })).toBeVisible();
  await expect(page.getByText("Needs your sign-off")).toBeVisible();
  await expect(page.getByText(/Rank overrides to review \(2\)/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Most urgent jobs" })).toBeVisible();
  await shot(page, "06-commissioner-home");
  await page.getByRole("button", { name: "Sign off for council" }).click();
  await expect(page.getByRole("status").filter({ hasText: /PK-\d{4} signed off for council\./ })).toBeVisible();
  await expect(page.getByText("Signed off", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Mark as reviewed" }).click();
  await expect(page.getByText("No new overrides since your last review.")).toBeVisible();
  await shot(page, "07-commissioner-signed-off");

  expect(errors).toEqual([]);
  await ctx.close();
});
