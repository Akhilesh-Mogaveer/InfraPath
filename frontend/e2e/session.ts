/**
 * Start a test browser the way a returning user arrives: signed in with a demo account through the real
 * sign-in endpoint, and past the once-per-session loading screen (which e2e/app.spec.ts covers on its own).
 */
import type { BrowserContext } from "@playwright/test";

export type DemoAccount = "commissioner" | "engineer" | "citizen";

export async function signIn(ctx: BrowserContext, as: DemoAccount = "commissioner") {
  const res = await ctx.request.post("/api/auth/login", {
    data: { email: `${as}@infrapath.demo`, password: "password123", portal: as === "citizen" ? "citizen" : "authority", role: as === "citizen" ? undefined : as },
  });
  if (!res.ok()) throw new Error(`Demo sign-in failed for ${as}: ${res.status()} ${await res.text()}`);
  const session = await res.json();
  await ctx.addInitScript((s) => {
    localStorage.setItem("infrapath.session.v1", JSON.stringify(s));
    sessionStorage.setItem("infrapath.booted", "1");
  }, session);
  return session.token as string;
}
