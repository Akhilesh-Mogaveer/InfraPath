/**
 * The citizen side in English, Kannada and Hindi: the language picker, the portal and its four-step report,
 * the citizen sign-in, and the public report and tracker pages. Staff pages stay in English whatever a
 * citizen picked in the same browser. Screenshots go to /docs/screens/citizen.
 */
import { signIn } from "./session";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS = path.join(import.meta.dirname, "..", "..", "docs", "screens", "citizen");
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

test.beforeAll(async ({ request }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  expect((await request.post("/api/demo/reset")).ok()).toBeTruthy();
});
test.afterAll(async ({ request }) => { await request.post("/api/demo/reset"); });

test("a citizen switches language and reports a problem in Kannada", async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await browser.newContext(PHONE);
  await signIn(ctx, "citizen");
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/citizen");
  await expect(page.getByRole("heading", { level: 1, name: /^Hello, / })).toBeVisible();
  await shot(page, "en-01-overview");

  // Pick Kannada from the header; the whole portal follows, and the choice survives a reload.
  await page.getByRole("button", { name: /^Language: English/ }).click();
  await page.getByRole("radio", { name: /ಕನ್ನಡ/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^ನಮಸ್ಕಾರ, / })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "kn");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: /^ನಮಸ್ಕಾರ, / })).toBeVisible();
  await shot(page, "kn-01-overview");

  // The four-step report, in Kannada.
  await page.getByRole("navigation", { name: "ನಾಗರಿಕ ಪೋರ್ಟಲ್" }).getByRole("link", { name: "ಸಮಸ್ಯೆ ವರದಿ ಮಾಡಿ" }).click();
  await expect(page.getByRole("heading", { name: "ಸಮಸ್ಯೆ ಏನು?" })).toBeVisible();
  await page.getByRole("radio", { name: /ಚರಂಡಿ ಅಡಚಣೆ/ }).click();
  await page.waitForTimeout(400);
  await shot(page, "kn-02-report-what");
  await page.getByRole("button", { name: "ಮುಂದೆ" }).click();
  await expect(page.getByRole("heading", { name: "ಅದು ಎಲ್ಲಿದೆ?" })).toBeVisible();
  await page.getByRole("button", { name: "ಮುಂದೆ" }).click();
  await page.getByLabel(/ಇನ್ನೇನಾದರೂ/).fill("ಮಳೆಯ ನಂತರ ರಸ್ತೆಯ ಮೇಲೆ ನೀರು");
  await page.getByRole("button", { name: "ಮುಂದೆ" }).click();
  await expect(page.getByText("ಮಳೆಯ ನಂತರ ರಸ್ತೆಯ ಮೇಲೆ ನೀರು")).toBeVisible();
  await shot(page, "kn-03-report-check");
  await page.getByRole("button", { name: "ವರದಿ ಕಳುಹಿಸಿ" }).click();
  const sent = page.getByRole("region", { name: "Report sent" });
  await expect(sent.getByText("ಕಳುಹಿಸಲಾಗಿದೆ")).toBeVisible({ timeout: 15_000 });
  await expect(sent).toContainText("ಮಳೆನೀರು ಮತ್ತು ಚರಂಡಿ ವಿಭಾಗ");
  await page.waitForTimeout(1200); // let the check mark finish drawing
  await shot(page, "kn-04-report-sent");

  await sent.getByRole("link", { name: "ಈ ವರದಿಯನ್ನು ಗಮನಿಸಿ" }).click();
  await expect(page.getByRole("list", { name: "ಪ್ರಗತಿ" })).toBeVisible();
  await expect(page.getByText(/ನೀವು ಇದನ್ನು ವರದಿ ಮಾಡಿದ್ದೀರಿ/)).toBeVisible();
  await shot(page, "kn-05-report-detail");

  // Hindi, from the profile page.
  await page.goto("/citizen/profile");
  await page.getByRole("radio", { name: /हिन्दी/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "प्रोफ़ाइल" })).toBeVisible();
  await page.goto("/citizen/reports");
  await expect(page.getByRole("heading", { level: 1, name: "मेरी शिकायतें" })).toBeVisible();
  await expect(page.getByText("नाली जाम").first()).toBeVisible();
  await shot(page, "hi-01-my-reports");

  expect(errors).toEqual([]);
  await ctx.close();
});

test("sign-in and the public pages follow the language; staff pages stay in English", async ({ browser }) => {
  test.setTimeout(90_000);
  const ctx = await browser.newContext(PHONE);
  await ctx.addInitScript(() => { localStorage.setItem("infrapath.lang", "hi"); sessionStorage.setItem("infrapath.booted", "1"); });
  const page = await ctx.newPage();

  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "नागरिक साइन इन" })).toBeVisible();
  await page.getByLabel("ईमेल").fill("citizen@infrapath.demo");
  await page.getByLabel("पासवर्ड", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "साइन इन", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("गलत पासवर्ड। फिर से कोशिश करें।");
  await shot(page, "hi-02-sign-in");

  await page.goto("/report");
  await expect(page.getByRole("heading", { name: "समस्या दर्ज करें" })).toBeVisible();
  await page.getByText("नाली जाम", { exact: true }).click();
  await page.getByRole("button", { name: "रिपोर्ट भेजें" }).click();
  await expect(page.getByRole("heading", { name: /शिकायत C-\d+/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("यह स्थान क्यों")).toBeVisible();
  await shot(page, "hi-03-public-report");
  await page.getByRole("link", { name: /शिकायत C-\d+ देखें/ }).click();
  await expect(page.getByText("इस शिकायत के साक्ष्य")).toBeVisible();

  // Staff sign-in and staff pages ignore the citizen's language.
  await page.goto("/authority-login");
  await expect(page.getByRole("button", { name: "Sign in to authority portal" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Language/ })).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("lang", "en-IN");
  await ctx.close();

  const staff = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await staff.addInitScript(() => localStorage.setItem("infrapath.lang", "kn"));
  await signIn(staff, "engineer");
  const sp = await staff.newPage();
  await sp.goto("/grievances");
  await expect(sp.getByRole("heading", { level: 1, name: "Grievances" })).toBeVisible();
  await expect(sp.locator("html")).toHaveAttribute("lang", "en-IN");
  await staff.close();
});

test("anyone can look a complaint up by its number, in their language", async ({ browser }) => {
  test.setTimeout(60_000);
  const ctx = await browser.newContext(PHONE);
  await ctx.addInitScript(() => { localStorage.setItem("infrapath.lang", "en"); sessionStorage.setItem("infrapath.booted", "1"); });
  const page = await ctx.newPage();

  // Reached from the sign-in page without an account
  await page.goto("/login");
  await page.getByRole("link", { name: "Check a complaint's status" }).click();
  await expect(page).toHaveURL(/\/status$/);
  await expect(page.getByRole("heading", { level: 1, name: "Complaint status" })).toBeVisible();

  // A number in the wrong shape is caught before asking the server; an unknown one says so
  await page.getByLabel("Complaint or report number").fill("hello");
  await page.getByRole("button", { name: "Check status" }).click();
  await expect(page.getByText("Enter a report number like RP-00485 or a case number like C-0290.")).toBeVisible();
  await page.getByLabel("Complaint or report number").fill("rp-99999");
  await page.getByRole("button", { name: "Check status" }).click();
  await expect(page).toHaveURL(/\/status\/RP-99999$/);
  await expect(page.getByRole("alert")).toHaveText("No complaint has the number RP-99999. Check the number on your receipt.");

  // A real case: stages, department, history, and nothing about who complained
  await page.getByLabel("Complaint or report number").fill("C-0290");
  await page.getByRole("button", { name: "Check status" }).click();
  const card = page.getByTestId("complaint-status");
  await expect(card.getByRole("heading", { level: 2 })).toContainText("Kottara Chowki");
  await expect(card.locator('[aria-current="step"]')).toHaveCount(1);
  await expect(card.getByText("Roads & Highways Department")).toBeVisible();
  await expect(card.getByText("Complaint received")).toBeVisible();
  await expect(page.getByText("This page never shows who complained.")).toBeVisible();
  await expect(page.getByRole("link", { name: "C-0290" })).toBeVisible();

  // The same page in Kannada
  await page.getByRole("button", { name: /Language: English/ }).click();
  await page.getByRole("radio", { name: /ಕನ್ನಡ/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "ದೂರಿನ ಸ್ಥಿತಿ" })).toBeVisible();
  await expect(card.getByText("ರಸ್ತೆ ಮತ್ತು ಹೆದ್ದಾರಿ ಇಲಾಖೆ")).toBeVisible();
  await ctx.close();
});
