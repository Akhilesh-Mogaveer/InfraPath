import { useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../components/Layout";
import { useUI } from "../lib/store";

type Item = {
  name: string;
  what: string;
  /** Where it sits on screen, step by step. */
  where: string[];
  to?: string;
  demo?: boolean;
  note?: string;
};

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Your day",
    items: [
      { name: "Today", what: "What is waiting for you, the most urgent jobs and what changed since yesterday.",
        where: ["Today"], to: "/today" },
      { name: "Sign off for council", what: "Approve the latest work package so the council PDF carries your sign-off.",
        where: ["Today", "Waiting for you", "Sign off for council"], to: "/today",
        note: "Shown in the Commissioner view once a package is prepared." },
      { name: "Rank overrides to review", what: "Changes to the ranking made since you last looked, with the reason and approver.",
        where: ["Today", "Rank overrides to review"], to: "/today" },
    ],
  },
  {
    title: "See how it works, live",
    items: [
      { name: "How a score is worked out", what: "Replays the Priority index for a job step by step with its real figures, then checks the answer against the engine.",
        where: ["Briefing", "How it's scored, under the dial"], to: "/", note: "Also in any open job: Why this, why now, How it's calculated." },
      { name: "How the work package is chosen", what: "Runs the solver with your settings and adds the chosen jobs one by one against the budget and crew time.",
        where: ["Work package", "Package settings", "Compute and show how it chooses"], to: "/planner" },
      { name: "How a report is trusted", what: "Scores location, photo, damage model and other reports, then weighs them into one trust figure.",
        where: ["Asset intelligence", "Evidence for this case", "How"], to: "/intelligence" },
      { name: "How silent wards are found", what: "Ranks zones by risk and by complaints and shows the gap that flags a silent ward.",
        where: ["Equity", "How silent wards are found"], to: "/equity" },
      { name: "Check the ledger chain", what: "Recomputes every override's SHA-256 on the server and walks the chain entry by entry.",
        where: ["Policy & ledger", "Override ledger", "Check the chain live"], to: "/policy?tab=ledger" },
    ],
  },
  {
    title: "Ranking and evidence",
    items: [
      { name: "Maintenance queue", what: "Every asset needing work, ranked by the Priority index (0 to 100).",
        where: ["Briefing", "Maintenance queue"], to: "/" },
      { name: "Why this, why now", what: "The share of the score from condition, consequence, citizen evidence, monsoon and equity.",
        where: ["Briefing", "click a job", "panel under the map"], to: "/?asset=D-14&section=why" },
      { name: "How the score is worked out", what: "The formula and each sub-factor behind one asset's score.",
        where: ["Briefing", "click a job", "How this score is worked out"], to: "/?asset=D-14&section=how" },
      { name: "Cost of delay", what: "Drag the slider to see how the score grows if the job waits 15 or 30 days.",
        where: ["Briefing", "click a job", "Cost of delay"], to: "/?asset=D-14&section=delay" },
      { name: "Citizen evidence", what: "The reports joined to an asset, with how much each one is trusted.",
        where: ["Briefing", "click a job", "Citizen evidence"], to: "/?asset=D-14&section=evidence" },
      { name: "Asset record", what: "Condition survey, age, inspections and past failures.",
        where: ["Briefing", "click a job", "Asset record"], to: "/?asset=D-14&section=record" },
      { name: "Filter by asset type", what: "Show only roads, drains, streetlights, water lines or buildings.",
        where: ["Briefing", "Asset type, top right"], to: "/?type=drain" },
      { name: "Map", what: "Every asset coloured by risk; click one to open it.",
        where: ["Briefing", "right-hand column"], to: "/" },
    ],
  },
  {
    title: "Monsoon",
    items: [
      { name: "Heavy-rain trigger", what: "When the 3-day forecast crosses the threshold, drains and low roads move up.",
        where: ["Briefing", "teal strip at the top"], to: "/" },
      { name: "Escalated jobs only", what: "The jobs the rain forecast moved up, and by how many places.",
        where: ["Briefing", "View escalated"], to: "/?view=escalated" },
      { name: "Road raised by a blocked drain", what: "A road next to a failing drain gets a higher likelihood of failure.",
        where: ["Briefing", "click a road", "Why this, why now"], to: "/" },
      { name: "Rain threshold", what: "The daily rainfall that triggers escalation, as a versioned policy setting.",
        where: ["Policy & ledger", "Weights", "Heavy-rain threshold"], to: "/policy" },
    ],
  },
  {
    title: "Work package and council",
    items: [
      { name: "Build a work package", what: "Set budget, crews, days and a zone cap; the best set of jobs is chosen for you.",
        where: ["Work package", "Package settings", "Compute package"], to: "/planner" },
      { name: "Compared with first-come-first-served", what: "How much more risk this package removes than funding complaints in arrival order.",
        where: ["Work package", "Risk removed"], to: "/planner" },
      { name: "Council justification PDF", what: "The package, method and sign-off block, ready for the council.",
        where: ["Work package", "Export justification PDF, top right"], to: "/planner" },
    ],
  },
  {
    title: "Fairness and accountability",
    items: [
      { name: "Silent wards", what: "Zones with high risk but few complaints, and the equity boost they get.",
        where: ["Equity"], to: "/equity" },
      { name: "Field inspection recommendations", what: "Wards to visit in person because reports look low for their risk.",
        where: ["Equity", "Field inspection recommendations"], to: "/equity" },
      { name: "Asset intelligence", what: "Report ingestion, asset matching, duplicate checks and evidence trust for incoming reports.",
        where: ["Asset intelligence"], to: "/intelligence" },
      { name: "Override a rank", what: "Move a job up or down with a reason and an approver; it is written to the ledger.",
        where: ["Briefing", "click a job", "Override rank"], to: "/?asset=D-14&section=override",
        note: "Also on Work package: hover a row and choose Override." },
      { name: "Policy weights", what: "How much safety, flood risk, evidence, equity and cost count; saving makes a new version.",
        where: ["Policy & ledger", "Weights"], to: "/policy" },
      { name: "Version history", what: "Every saved policy, who saved it and what changed.",
        where: ["Policy & ledger", "Version history"], to: "/policy?tab=history" },
      { name: "Override ledger", what: "Every rank change, checked for tampering, with CSV export.",
        where: ["Policy & ledger", "Override ledger"], to: "/policy?tab=ledger" },
    ],
  },
  {
    title: "Response and field work",
    items: [
      { name: "Decision center", what: "Risk hotspots, failure prediction and budget-aware scheduling across the network.", where: ["Decision center"], to: "/decision" },
      { name: "Grievances", what: "Citizen complaints triaged, merged when duplicated, prioritised and tracked against their deadline.", where: ["Grievances"], to: "/grievances" },
      { name: "Grievance analytics", what: "Resolution times, deadline breaches and which departments are falling behind.", where: ["Grievances", "Analytics"], to: "/grievances/analytics" },
      { name: "Log a grievance", what: "Record a complaint received by phone or at the counter.", where: ["Grievances", "Submit complaint"], to: "/grievances/submit" },
      { name: "Emergency response", what: "Live incidents, team dispatch and escalation when a response deadline is missed.", where: ["Emergency response"], to: "/emergency" },
      { name: "Inspection lab", what: "Run damage detection on an inspection photo and attach the finding to an asset.", where: ["Inspection lab"], to: "/inspection" },
    ],
  },
  {
    title: "Signing in",
    items: [
      { name: "Welcome page", what: "What InfraPath does, with the way in for staff and for citizens.", where: ["Sign out", "Welcome"], to: "/welcome" },
      { name: "Authority sign-in", what: "Engineers and the commissioner sign in here; demo accounts are one click away.", where: ["Welcome", "Open Authority Portal"], to: "/authority-login" },
      { name: "Citizen portal", what: "Citizens sign in or register to report problems, follow their reports and see issues nearby.", where: ["Welcome", "Get Started"], to: "/login" },
    ],
  },
  {
    title: "Citizens and demo",
    items: [
      { name: "Report a problem", what: "The citizen's phone screen: photo, location and category.",
        where: ["View as: Citizen", "Report a problem"], to: "/report" },
      { name: "Track a case", what: "Where a citizen's report stands and which asset it joined.",
        where: ["Report a problem", "Send report", "Track case"], to: "/report" },
      { name: "Demo controls", what: "Simulate heavy rain or restore the demo data.",
        where: ["Press D on any page"], demo: true },
    ],
  },
];

/** A map of the product: every feature, where it sits on screen, and a link straight to it. */
export function GuidePage() {
  const [q, setQ] = useState("");
  const toggleDemo = useUI((s) => s.toggleDemo);
  const needle = q.trim().toLowerCase();
  const match = (i: Item) => !needle || [i.name, i.what, ...i.where].join(" ").toLowerCase().includes(needle);
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter(match) })).filter((g) => g.items.length);
  return (
    <div className="w-full max-w-7xl mx-auto px-8 py-8 flex flex-col gap-8">
      <PageHeader title="Where to find things" sub="Every feature, where it sits on screen, and a link that takes you there">
        <label htmlFor="guide-q" className="sr-only">Find a feature</label>
        <input id="guide-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a feature, for example PDF"
          className="w-72 px-3 py-1.5 border border-rule rounded-md bg-card text-sm focus:border-accent" />
      </PageHeader>
      {groups.length === 0 && <p className="text-sm text-ink-2">Nothing matches “{q}”. Try another word, such as rain, ledger or PDF.</p>}
      <div className="columns-2 gap-6">
        {groups.map((g) => (
          <section key={g.title} aria-labelledby={`g-${g.title}`} className="border border-rule rounded-lg bg-card overflow-hidden break-inside-avoid mb-6">
            <h2 id={`g-${g.title}`} className="px-4 py-3 border-b border-rule bg-paper text-[15px] leading-[22px] font-semibold">{g.title}</h2>
            <ul>
              {g.items.map((i) => (
                <li key={i.name} className="px-4 py-3 border-b border-rule last:border-b-0 flex items-start gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold">{i.name}</div>
                    <p className="text-[13px] leading-[18px] text-ink-2 mt-0.5">{i.what}</p>
                    <ol className="flex flex-wrap items-center gap-x-1.5 mt-1.5 text-xs text-muted" aria-label="Where it is">
                      {i.where.map((w, k) => (
                        <li key={k} className="flex items-center gap-1.5">
                          {k > 0 && <span aria-hidden>›</span>}
                          <span className={k === 0 ? "text-ink font-medium" : ""}>{w}</span>
                        </li>
                      ))}
                    </ol>
                    {i.note && <p className="text-xs text-muted mt-1">{i.note}</p>}
                  </div>
                  {i.to ? (
                    <Link to={i.to} className="btn shrink-0 px-2.5 py-1 rounded-md text-accent text-sm font-semibold hover:bg-accent-soft"
                      aria-label={`Open ${i.name}`}>Open</Link>
                  ) : i.demo ? (
                    <button type="button" onClick={toggleDemo}
                      className="btn shrink-0 px-2.5 py-1 rounded-md text-accent text-sm font-semibold hover:bg-accent-soft"
                      aria-label={`Open ${i.name}`}>Open</button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
