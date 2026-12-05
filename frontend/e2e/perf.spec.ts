import { signIn } from "./session";
/**
 * First Briefing load against a production build (`vite preview`): time until the queue is visible and the
 * map has drawn its assets, and bytes transferred by type. Run with BASE_URL pointing at the preview server.
 */
import { test } from "@playwright/test";

test("first Briefing load", async ({ browser }) => {
  test.setTimeout(90_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signIn(ctx);
  await ctx.addInitScript(() => localStorage.setItem("infrapath.role", "engineer"));
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  const bytes: Record<string, number> = {};
  const urls = new Map<string, string>();
  cdp.on("Network.responseReceived", (e) => urls.set(e.requestId, e.response.url));
  cdp.on("Network.loadingFinished", (e) => {
    const u = urls.get(e.requestId) ?? "";
    if (/tiles\.openfreemap|openfreemap\.org/.test(u)) { bytes.basemap = (bytes.basemap ?? 0) + e.encodedDataLength; return; }
    const k = u.includes("/api/") ? `api ${new URL(u).pathname.replace(/\/api\//, "")}` : u.endsWith(".js") ? "js" : u.endsWith(".css") ? "css" : /\.(woff2?|ttf)$/.test(u) ? "fonts" : "other";
    bytes[k] = (bytes[k] ?? 0) + e.encodedDataLength;
  });
  const t0 = Date.now();
  await page.goto("/");
  await page.getByRole("list", { name: "Maintenance queue, ranked" }).locator("button[data-row]").first().waitFor();
  const queueMs = Date.now() - t0;
  // production builds do not expose the map object; the loading note goes away once the asset layer is drawn
  await page.getByText("Loading map layers").waitFor({ state: "hidden", timeout: 30_000 });
  const mapMs = Date.now() - t0;
  await page.waitForLoadState("networkidle");
  const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;
  const own = Object.entries(bytes).filter(([k]) => k !== "basemap").reduce((a, [, v]) => a + v, 0);
  console.log(JSON.stringify({ queueMs, mapMs, appKB: Math.round(own / 1024), basemapKB: Math.round((bytes.basemap ?? 0) / 1024),
    detail: Object.fromEntries(Object.entries(bytes).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, kb(v)])) }, null, 1));
  await ctx.close();
});
