/**
 * The operations pages against the real server: a grievance worked from review to a resolved repair photo,
 * a field inspection, an emergency dispatched, a queue job assigned, and a citizen who reports a problem and
 * then sees the city act on it. Screenshots go to /docs/screens/ops.
 */
import { signIn } from "./session";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS = path.join(import.meta.dirname, "..", "..", "docs", "screens", "ops");
const PHOTO = path.join(import.meta.dirname, "..", "public", "images", "auth-bridge.jpg");
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

test.beforeAll(async ({ request }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  expect((await request.post("/api/demo/reset")).ok()).toBeTruthy();
});
test.afterAll(async ({ request }) => { await request.post("/api/demo/reset"); });

test("staff work a grievance, an inspection, an emergency and a job", async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signIn(ctx, "engineer");
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // Grievance: review -> assign -> start work -> send proof of work, which someone else must verify
  await page.goto("/grievances");
  await page.getByRole("radio", { name: /^Under Review/ }).click();
  const first = page.locator("tbody tr").first().getByRole("link");
  const title = await first.textContent();
  await first.click();
  await expect(page.getByRole("heading", { level: 1, name: title! })).toBeVisible();
  const caseId = page.url().split("/").pop()!;
  await shot(page, "01-grievance-detail");
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByText("Status changed to Assigned").or(page.getByText(/^Assigned to /)).first()).toBeVisible();
  await page.getByRole("button", { name: "Start work" }).click();
  await expect(page.getByRole("button", { name: "Send proof for verification" })).toBeDisabled();
  await page.locator("#proof-files").setInputFiles(PHOTO);
  await page.locator("#proof-note").fill("Cleared the blockage and flushed the line");
  await page.getByRole("button", { name: "Send proof for verification" }).click();
  await expect(page.getByText(/^Proof of work submitted \(PF-/).first()).toBeVisible();
  await expect(page.getByText("Waiting to be verified").first()).toBeVisible();
  await shot(page, "02-proof-sent");

  // The officer who sent the proof cannot approve it
  await page.goto(`/verification?proof=PF-${caseId}-1`);
  await expect(page.getByText("You sent this proof, so someone else must verify it.")).toBeVisible();

  // The commissioner checks it and closes the grievance
  const boss = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signIn(boss, "commissioner");
  const bp = await boss.newPage();
  // Three seeded demo proofs are already waiting, so this one makes four
  await bp.goto("/verification");
  await expect(bp.getByRole("link", { name: /Work verification/ })).toContainText("4");
  await expect(bp.getByRole("tab", { name: /Waiting/ })).toContainText("4");
  await bp.goto(`/verification?proof=PF-${caseId}-1`);
  await expect(bp.getByText(caseId).first()).toBeVisible();
  await expect(bp.getByText("New picture.").first()).toBeVisible();
  await shot(bp, "08-work-verification");
  await bp.getByRole("button", { name: "Approve and close grievance" }).click();
  await expect(bp.getByRole("link", { name: /Work verification/ })).toContainText("3");
  await bp.goto(`/grievances/${caseId}`);
  await expect(bp.locator("header, section").getByText("Resolved", { exact: true }).first()).toBeVisible();
  await expect(bp.getByText(/^Proof PF-.+ verified/).first()).toBeVisible();
  await boss.close();

  // Anyone with the case number sees it fixed, with the verified photo, and never who complained
  const pub = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await pub.goto(`/status/${caseId}`);
  const card = pub.getByTestId("complaint-status");
  await expect(card.getByText(/^Fixed\. The proof of work was checked/)).toBeVisible();
  await expect(card.getByRole("img", { name: "Finished work, photo 1" })).toBeVisible();
  await expect(card.getByText("The proof was checked and the complaint closed")).toBeVisible();
  await pub.waitForTimeout(1200); // let the stage bars finish filling
  await shot(pub, "09-complaint-status-fixed");
  await pub.close();

  // Inspection lab: the server grades the photo and checks it is usable
  await page.goto("/inspection");
  await page.locator("#ins-photo").setInputFiles(PHOTO);
  await page.getByLabel("Asset (optional)").fill("R-1890");
  await page.getByRole("button", { name: "Inspect photo" }).click();
  const result = page.getByRole("region", { name: "Inspection result" });
  await expect(result).toBeVisible({ timeout: 15_000 });
  await expect(result.getByText(/of 5/).first()).toBeVisible();
  await shot(page, "03-inspection-result");

  // Emergency: dispatch the recommended team and start the response
  await page.goto("/emergency");
  await expect(page.getByRole("listbox", { name: "Incidents" }).getByRole("option").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Dispatch" }).click();
  await expect(page.getByText(/is on this\./)).toBeVisible();
  await page.getByRole("button", { name: "Move to Response in Progress" }).click();
  await expect(page.getByRole("list", { name: "Lifecycle" }).locator('[aria-current="step"]')).toHaveText("Response in Progress");
  await shot(page, "04-emergency-dispatched");

  // Decision center: assign the top job
  await page.goto("/decision");
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.locator("tbody tr").first().getByText("Assigned", { exact: true })).toBeVisible();
  await shot(page, "05-decision-center");

  expect(errors).toEqual([]);
  await ctx.close();
});

test("a citizen reports a problem and sees the city act on it", async ({ browser, request }) => {
  test.setTimeout(120_000);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await signIn(ctx, "citizen");
  const page = await ctx.newPage();
  await page.goto("/citizen/report");
  await page.getByRole("radio", { name: /Drain blockage/ }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel(/Anything else/).fill("Water across the road after an hour of rain");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Water across the road after an hour of rain")).toBeVisible();
  await page.getByRole("button", { name: "Send report" }).click();
  const sent = page.getByRole("region", { name: "Report sent" });
  await expect(sent).toBeVisible({ timeout: 15_000 });
  await shot(page, "06-citizen-sent");
  await sent.getByRole("link", { name: "Follow this report" }).click();
  const caseId = page.url().split("/").pop()!;

  // Staff assign it through the API; the citizen's page shows the officer and the update.
  const staff = await (await request.post("/api/auth/login", { data: { email: "engineer@infrapath.demo", password: "password123" } })).json();
  const g = await (await request.get(`/api/ops/grievances/${caseId}`)).json();
  const r = await request.post(`/api/ops/grievances/${caseId}/assign`, {
    headers: { Authorization: `Bearer ${staff.token}` }, data: { officer: g.officers[0] },
  });
  expect(r.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByText(`Assigned to ${g.officers[0]}`)).toBeVisible();
  await page.goto("/citizen/reports");
  await expect(page.getByRole("link", { name: new RegExp(caseId) })).toBeVisible();
  await shot(page, "07-citizen-my-reports");
  await ctx.close();
});
