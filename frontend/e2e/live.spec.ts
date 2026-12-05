/**
 * The live "how it works" calculations: each one fetches real figures, walks through the arithmetic and must
 * end by agreeing with the engine that produced the number on screen. Writes screenshots to /docs/screens/live.
 */
import { signIn } from "./session";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS = path.join(import.meta.dirname, "..", "..", "docs", "screens", "live");
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

test.beforeAll(async ({ request }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  expect((await request.post("/api/demo/reset")).ok()).toBeTruthy();
});

async function finish(page: Page, title: RegExp) {
  const drawer = page.getByRole("dialog", { name: title });
  await expect(drawer).toBeVisible();
  // It must actually be working through the steps before we skip ahead.
  await expect(drawer.getByText("Real figures received in")).toBeVisible();
  await drawer.getByRole("button", { name: "Skip to result" }).click({ timeout: 10_000 }).catch(() => {});
  await expect(drawer.getByRole("region", { name: "Result" })).toBeVisible();
  return drawer;
}

test("live calculations agree with the engines", async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signIn(ctx);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // Priority index, from the lead on the briefing
  await page.goto("/");
  await page.getByRole("button", { name: "How it's scored" }).click();
  let d = page.getByRole("dialog", { name: /Priority index is worked out/ });
  await expect(d.getByText(/Calculating/)).toBeVisible();
  await shot(page, "01-score-calculating");
  d = await finish(page, /Priority index is worked out/);
  await expect(d.getByText(/Matches the ranking engine/)).toBeVisible();
  await shot(page, "02-score-result");
  await page.keyboard.press("Escape");

  // Work package: runs the real solver
  await page.goto("/planner");
  await expect(page.getByRole("region", { name: "Selected jobs" }).locator("tbody tr").first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Compute and show how it chooses" }).click();
  d = await finish(page, /How the work package is chosen/);
  await expect(d.getByText(/Within the budget/)).toBeVisible();
  await shot(page, "03-package-result");
  await page.keyboard.press("Escape");

  // Silent wards
  await page.goto("/equity");
  await page.getByRole("button", { name: "How silent wards are found" }).click();
  d = await finish(page, /How silent wards are found/);
  await expect(d.getByText(/agrees with the equity engine/)).toBeVisible();
  await page.keyboard.press("Escape");

  // Report trust
  await page.goto("/intelligence");
  await page.getByRole("button", { name: /trust is worked out/ }).first().click();
  d = await finish(page, /is trusted/);
  await expect(d.getByText(/Matches the evidence engine/)).toBeVisible();
  await shot(page, "04-trust-result");
  await page.keyboard.press("Escape");

  // Ledger chain
  await page.goto("/policy?tab=ledger");
  await page.getByRole("button", { name: "Check the chain live" }).click();
  d = await finish(page, /Check the override ledger/);
  await expect(d.getByRole("region", { name: "Result" })).toContainText("Intact");
  await shot(page, "05-ledger-result");

  expect(errors).toEqual([]);
  await ctx.close();
});
