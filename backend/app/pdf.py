"""F7 — Council justification PDF (ReportLab, IBM Plex).

WeasyPrint needs GTK/Pango native libraries that are unreliable on Windows
venue laptops, so the document is drawn with ReportLab directly (see DECISIONS.md).
"""
from __future__ import annotations

import io
from datetime import datetime, timedelta, timezone
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate, CondPageBreak, Flowable, Frame, KeepTogether, PageBreak, PageTemplate, Paragraph, Spacer, Table,
    TableStyle,
)

from .engine.constants import RISK_LABELS, TYPE_LABEL

FONTS = Path(__file__).parent / "fonts"
IST = timezone(timedelta(hours=5, minutes=30))

INK = colors.HexColor("#1A1A17")
INK2 = colors.HexColor("#4A4A44")
MUTED = colors.HexColor("#77756C")
RULE = colors.HexColor("#D9D5CB")
PAPER = colors.HexColor("#FAF8F4")
ACCENT = colors.HexColor("#1F4E6B")
FACTOR_COLORS = {
    "condition": colors.HexColor("#8C2D19"),
    "consequence": colors.HexColor("#C46A2B"),
    "evidence": colors.HexColor("#1F4E6B"),
    "monsoon": colors.HexColor("#5B8DA8"),
    "equity": colors.HexColor("#7A7A3A"),
}
RISK_COLORS = [colors.HexColor(c) for c in ("#EFE6D2", "#E9C98B", "#DE9A4A", "#C2562A", "#8C1D18")]

_registered = False


def _fonts():
    global _registered
    if _registered:
        return
    try:
        pdfmetrics.registerFont(TTFont("Plex", str(FONTS / "IBMPlexSans-Regular.ttf")))
        pdfmetrics.registerFont(TTFont("Plex-Medium", str(FONTS / "IBMPlexSans-Medium.ttf")))
        pdfmetrics.registerFont(TTFont("Plex-SemiBold", str(FONTS / "IBMPlexSans-SemiBold.ttf")))
        pdfmetrics.registerFont(TTFont("Plex-Italic", str(FONTS / "IBMPlexSans-Italic.ttf")))
        pdfmetrics.registerFont(TTFont("PlexMono", str(FONTS / "IBMPlexMono-Regular.ttf")))
        pdfmetrics.registerFont(TTFont("PlexMono-Medium", str(FONTS / "IBMPlexMono-Medium.ttf")))
    except Exception:  # noqa: BLE001  fall back to core fonts
        for a, b in (("Plex", "Helvetica"), ("Plex-Medium", "Helvetica-Bold"), ("Plex-SemiBold", "Helvetica-Bold"),
                     ("Plex-Italic", "Helvetica-Oblique"), ("PlexMono", "Courier"), ("PlexMono-Medium", "Courier-Bold")):
            pdfmetrics.registerFontFamily(a)
            globals()["_alias_" + a] = b
    _registered = True


def inr(n: float) -> str:
    """Indian formatting: ₹3.2 lakh, ₹1.15 crore, ₹45,000."""
    n = float(n)
    if n >= 1e7:
        return f"₹{n / 1e7:.2f} crore"
    if n >= 1e5:
        v = n / 1e5
        return f"₹{v:.1f} lakh" if v < 100 else f"₹{v:.0f} lakh"
    s = f"{int(round(n)):d}"
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        s = ",".join(parts) + "," + tail
    return f"₹{s}"


def indian_int(n: int) -> str:
    return inr(n)[1:] if n < 1e5 else f"{n:,}"


S = {}


def _styles():
    if S:
        return S
    base = dict(fontName="Plex", fontSize=9.5, leading=13.5, textColor=INK)
    S["body"] = ParagraphStyle("body", **base)
    S["small"] = ParagraphStyle("small", **{**base, "fontSize": 8, "leading": 11, "textColor": INK2})
    S["muted"] = ParagraphStyle("muted", **{**base, "fontSize": 8, "leading": 11, "textColor": MUTED})
    S["cell"] = ParagraphStyle("cell", **{**base, "fontSize": 8.2, "leading": 11})
    S["cellr"] = ParagraphStyle("cellr", **{**base, "fontSize": 8.2, "leading": 11, "alignment": TA_RIGHT, "fontName": "PlexMono"})
    S["cellm"] = ParagraphStyle("cellm", **{**base, "fontSize": 8.2, "leading": 11, "fontName": "PlexMono"})
    S["h1"] = ParagraphStyle("h1", fontName="Plex-SemiBold", fontSize=22, leading=27, textColor=INK, spaceAfter=6)
    S["h2"] = ParagraphStyle("h2", fontName="Plex-SemiBold", fontSize=13, leading=17, textColor=INK, spaceBefore=4, spaceAfter=8)
    S["h3"] = ParagraphStyle("h3", fontName="Plex-Medium", fontSize=9.5, leading=13, textColor=INK, spaceBefore=8, spaceAfter=4)
    S["eyebrow"] = ParagraphStyle("eyebrow", fontName="Plex-Medium", fontSize=8, leading=11, textColor=ACCENT)
    S["fig"] = ParagraphStyle("fig", fontName="Plex-SemiBold", fontSize=19, leading=21, textColor=INK)
    S["figlabel"] = ParagraphStyle("figlabel", fontName="Plex", fontSize=7.8, leading=10, textColor=MUTED)
    S["formula"] = ParagraphStyle("formula", fontName="PlexMono-Medium", fontSize=11, leading=16, textColor=INK)
    return S


class StackBar(Flowable):
    """Horizontal stacked contribution bar."""

    def __init__(self, contributions: dict, width=46 * mm, height=3.2 * mm):
        super().__init__()
        self.c, self.width, self.height = contributions, width, height

    def draw(self):
        x = 0
        for k in ("condition", "consequence", "evidence", "monsoon", "equity"):
            w = self.width * max(0.0, self.c.get(k, 0))
            if w <= 0:
                continue
            self.canv.setFillColor(FACTOR_COLORS[k])
            self.canv.rect(x, 0, w, self.height, stroke=0, fill=1)
            x += w


class Swatch(Flowable):
    def __init__(self, color, size=2.6 * mm):
        super().__init__()
        self.color, self.width, self.height = color, size, size

    def draw(self):
        self.canv.setFillColor(self.color)
        self.canv.rect(0, 0, self.width, self.height, stroke=0, fill=1)


def _table(rows, widths, header=True, zebra=False, align_right_cols=()):
    t = Table(rows, colWidths=widths, repeatRows=1 if header else 0)
    st = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, RULE),
    ]
    if header:
        st += [("FONTNAME", (0, 0), (-1, 0), "Plex-Medium"), ("FONTSIZE", (0, 0), (-1, 0), 7.6),
               ("TEXTCOLOR", (0, 0), (-1, 0), MUTED), ("LINEBELOW", (0, 0), (-1, 0), 0.8, INK)]
    for c in align_right_cols:
        st.append(("ALIGN", (c, 0), (c, -1), "RIGHT"))
    t.setStyle(TableStyle(st))
    return t


def _P(text, style="cell"):
    return Paragraph(text, _styles()[style])


def _fmt_dt(iso: str | datetime) -> str:
    d = datetime.fromisoformat(iso) if isinstance(iso, str) else iso
    return d.astimezone(IST).strftime("%d %b %Y, %H:%M IST")


def build_pdf(pkg: dict, overrides: list[dict], engine, versions: list[dict]) -> bytes:
    _fonts()
    st = _styles()
    buf = io.BytesIO()
    W, H = A4
    margin = 18 * mm
    gen = _fmt_dt(pkg["generated_at"])

    def on_page(c, doc):
        c.saveState()
        c.setFillColor(PAPER)
        c.rect(0, 0, W, H, stroke=0, fill=1)
        c.setStrokeColor(RULE)
        c.setLineWidth(0.5)
        c.line(margin, H - 12 * mm, W - margin, H - 12 * mm)
        c.line(margin, 13 * mm, W - margin, 13 * mm)
        c.setFont("Plex-Medium", 7.5)
        c.setFillColor(INK)
        c.drawString(margin, H - 10 * mm, "InfraPath · Maintenance work package justification")
        c.setFont("PlexMono", 7.5)
        c.drawRightString(W - margin, H - 10 * mm, f"{pkg['id']} · weights v{pkg['weights_version']}")
        c.setFont("Plex", 7)
        c.setFillColor(MUTED)
        c.drawString(margin, 9 * mm, "Demo data: OSM geography + synthetic condition records. Demo zones, not official ward boundaries.")
        c.setFont("PlexMono", 7)
        c.drawRightString(W - margin, 9 * mm, f"Page {doc.page}")
        c.restoreState()

    doc = BaseDocTemplate(buf, pagesize=A4, leftMargin=margin, rightMargin=margin, topMargin=18 * mm,
                          bottomMargin=18 * mm, title=f"InfraPath justification {pkg['id']}", author="InfraPath",
                          subject="Maintenance work package justification")
    frame = Frame(margin, 18 * mm, W - 2 * margin, H - 36 * mm, id="f", leftPadding=0, rightPadding=0,
                  topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate(id="p", frames=[frame], onPage=on_page)])
    cw = W - 2 * margin
    sel = pkg["selected"]
    zones = sorted({j["zone_name"] for j in sel})
    tot = pkg["totals"]
    fc = pkg["fcfs"]
    story: list = []

    # ------------------------------------------------------------ cover
    story += [Spacer(1, 14 * mm), _P("FOR COUNCIL RECORD", "eyebrow"), Spacer(1, 3 * mm),
              _P("Maintenance work package:<br/>basis for selection", "h1"), Spacer(1, 2 * mm),
              _P(f"Mangaluru demo zones covered: {', '.join(zones) if zones else 'none'}.", "body"),
              Spacer(1, 10 * mm)]
    figs = [
        (inr(pkg["budget_inr"]), "Budget"),
        (f"{pkg['crews']} × {pkg['days']} d", "Crews × days"),
        (f"{tot['jobs']}", "Jobs selected"),
        (inr(tot["cost_inr"]), "Committed cost"),
    ]
    figs2 = [
        (f"{tot['crew_days']:g} / {pkg['crew_capacity']:g}", "Crew-days used / available"),
        (f"{tot['risk_removed']:,.1f}", "Risk removed (Σ priority × reduction)"),
        (f"{pkg['multiplier']:.2f}×" if pkg.get("multiplier") else "n/a", "vs first-come-first-served"),
        (f"v{pkg['weights_version']}", "Policy weights version"),
    ]
    for row in (figs, figs2):
        t = Table([[_P(a, "fig") for a, _ in row], [_P(b, "figlabel") for _, b in row]], colWidths=[cw / 4] * 4)
        t.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 1),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 1), ("LINEABOVE", (0, 0), (-1, 0), 0.8, INK)]))
        story += [t, Spacer(1, 7 * mm)]
    rain = pkg["rain"]
    meta_rows = [
        ["Prepared", gen],
        ["Package", pkg["id"]],
        ["Solver", f"{pkg['method']}, {pkg['solve_seconds']:.2f} s"],
        ["Rain status", (f"Heavy rain forecast: {rain['max_mm']:.0f} mm on {rain['max_day']} ({rain['source']})"
                         if rain["active"] else f"No heavy rain forecast (max {rain['max_mm']:.0f} mm, {rain['source']})")],
        ["Queue considered", f"{pkg['queue_size']} assets in the ranked maintenance queue"],
        ["Comparison", f"First-come-first-served with the same budget funds {fc['jobs']} jobs and removes "
                       f"{fc['risk_removed']:,.1f} risk units; this package removes {tot['risk_removed']:,.1f}."],
    ]
    t = _table([[_P(a, "muted"), _P(b, "cell")] for a, b in meta_rows], [38 * mm, cw - 38 * mm], header=False)
    story += [t, Spacer(1, 10 * mm),
              _P("Every figure in this document is computed from the asset register, citizen evidence and the policy "
                 "weights in force when the package was generated. Rank overrides are recorded with reason and approver "
                 "in Section 3.", "small"),
              PageBreak()]

    # ------------------------------------------------------------ 1. package table
    story += [_P("1. Selected work package", "h2"),
              _P("Jobs in queue rank order. Rank is the position in the city-wide maintenance queue after any recorded "
                 "overrides.", "small"), Spacer(1, 3 * mm)]
    rows = [["Rank", "Asset", "Why this, why now", "Cost", "Crew-days"]]
    for j in sel:
        tag = " <font color='#1F4E6B'>· overridden</font>" if j.get("override") else ""
        rows.append([_P(f"{j['rank']}", "cellm"),
                     _P(f"<font name='Plex-Medium'>{j['asset_id']}</font>{tag}<br/>"
                        f"<font color='#77756C'>{TYPE_LABEL[j['type']]}, {j['zone_name']}</font>", "cell"),
                     _P(j["reason"], "cell"), _P(inr(j["cost_inr"]), "cellr"), _P(f"{j['crew_days']:g}", "cellr")])
    rows.append(["", _P("<font name='Plex-Medium'>Total</font>", "cell"), _P(f"{tot['jobs']} jobs", "cell"),
                 _P(f"<font name='PlexMono-Medium'>{inr(tot['cost_inr'])}</font>", "cellr"),
                 _P(f"<font name='PlexMono-Medium'>{tot['crew_days']:g}</font>", "cellr")])
    story.append(_table(rows, [12 * mm, 40 * mm, cw - 12 * mm - 40 * mm - 26 * mm - 18 * mm, 26 * mm, 18 * mm],
                        align_right_cols=(3, 4)))
    story.append(PageBreak())

    # ------------------------------------------------------------ 2. factor breakdown
    story += [_P("2. Factor breakdown per job", "h2"),
              _P("Priority = PoF × CoF × (1 + w<sub>e</sub>·E) × (1 + w<sub>d</sub>·D) × (1 + w<sub>q</sub>·Q). "
                 "The bar shows each factor's share of the score (share of log-priority), so the five segments "
                 "always add to 100 %.", "small"), Spacer(1, 3 * mm)]
    cells, widths = [], []
    for k in FACTOR_COLORS:
        cells += [Swatch(FACTOR_COLORS[k]), _P(k.capitalize(), "small")]
        widths += [5 * mm, 26 * mm]
    legend = Table([cells], colWidths=widths, hAlign="LEFT")
    legend.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 0)]))
    story += [legend, Spacer(1, 3 * mm)]
    rows = [["Rank", "Asset", "PoF", "CoF", "E", "D", "Q", "Index", "Risk", "Contribution"]]
    for j in sel:
        rows.append([_P(str(j["rank"]), "cellm"), _P(j["asset_id"], "cellm"), _P(f"{j['pof']:.2f}", "cellr"),
                     _P(f"{j['cof']:.2f}", "cellr"), _P(f"{j['E']:.2f}", "cellr"), _P(f"{j['D']:.2f}", "cellr"),
                     _P(f"{j['Q']:.2f}", "cellr"), _P(str(j.get("index", round(j["priority"]))), "cellr"),
                     _P(RISK_LABELS[j["risk_class"]], "cell"), StackBar(j["contributions"], width=40 * mm)])
    story.append(_table(rows, [11 * mm, 17 * mm, 12 * mm, 12 * mm, 11 * mm, 11 * mm, 11 * mm, 15 * mm, 17 * mm, cw - 117 * mm],
                        align_right_cols=(2, 3, 4, 5, 6, 7)))
    story.append(PageBreak())

    # ------------------------------------------------------------ 3. override ledger
    story += [_P("3. Override ledger", "h2"),
              _P("Append-only record of manual rank changes. An override never edits the score; it records who moved "
                 "a job, by how much, why, and who approved it.", "small"), Spacer(1, 3 * mm)]
    if overrides:
        rows = [["#", "When", "Asset", "Rank", "Reason", "Entered by / approver"]]
        for o in overrides:
            rows.append([_P(str(o["id"]), "cellm"), _P(_fmt_dt(o["created_at"]), "cell"), _P(o["asset_id"], "cellm"),
                         _P(f"{o['from_rank']} → {o['to_rank']}", "cellm"), _P(o["reason"], "cell"),
                         _P(f"{o['author']}<br/><font color='#77756C'>{o['approver']}</font>", "cell")])
        story.append(_table(rows, [8 * mm, 30 * mm, 17 * mm, 17 * mm, cw - 8 * mm - 30 * mm - 17 * mm - 17 * mm - 40 * mm, 40 * mm]))
    else:
        story.append(_P("No overrides recorded. The package follows the computed ranking.", "body"))
    story += [Spacer(1, 8 * mm), _P("Policy weights in force", "h3")]
    w = pkg["weights"]
    labels = [("safety", "Safety: weight of hospitals, schools and markets within 200 m"),
              ("flood", "Flood risk (w<sub>d</sub>)"), ("evidence", "Citizen evidence (w<sub>e</sub>)"),
              ("equity", "Equity boost, capped at ×1.25 (w<sub>q</sub>)"), ("cost_efficiency", "Cost-efficiency preference in the optimizer")]
    story.append(_table([["Weight", "Value"]] + [[_P(l, "cell"), _P(f"{w[k]:.2f}", "cellr")] for k, l in labels],
                        [cw - 30 * mm, 30 * mm], align_right_cols=(1,)))
    story += [Spacer(1, 6 * mm), _P("Version history", "h3")]
    rows = [["Version", "When", "By", "Change"]]
    for v in reversed(versions[-8:]):
        diff = ", ".join(f"{k} {a:g} → {b:g}" for k, (a, b) in v["diff"].items()) or (v["note"] or "Initial policy")
        rows.append([_P(f"v{v['version']}", "cellm"), _P(_fmt_dt(v["created_at"]), "cell"), _P(v["author"], "cell"), _P(diff, "cell")])
    story.append(_table(rows, [16 * mm, 34 * mm, 34 * mm, cw - 84 * mm]))
    story.append(PageBreak())

    # ------------------------------------------------------------ 4. methodology
    story += [_P("4. Methodology", "h2"), _P("Priority = PoF × CoF × (1 + w<sub>e</sub>·E) × (1 + w<sub>d</sub>·D) × (1 + w<sub>q</sub>·Q)", "formula"),
              Spacer(1, 4 * mm)]
    method = [
        ("PoF, likelihood of failure (1–5)", "1 + 4 × (0.50 condition deficit + 0.20 age against design life + 0.15 days since "
         "last inspection (capped at 2 years) + 0.15 past failures (capped at 5))."),
        ("CoF, consequence of failure (1–5)", "1 + 4 × weighted mean of usage (road class or population served), proximity to "
         "a hospital, school or market within 200 m (scaled by the safety weight), location in a flood-prone zone, and "
         "asset-type criticality."),
        ("E, citizen evidence (0–1)", "E = 1 − exp(−Σ trust / 3) over the asset's open cases. Each report's trust is a weighted "
         "sum of GPS accuracy (0.20), photo present and not a duplicate by perceptual hash (0.25), severity-model confidence "
         "(0.20), reporter history (0.20) and time consistency (0.15). Volume saturates: thirty copies of one complaint "
         "cannot outweigh a single verified severe defect."),
        ("D, delay and monsoon risk (0–1)", "Each zone gets its own 3-day Open-Meteo forecast. When the zone's wettest day "
         "reaches the threshold (policy setting, default 25 mm), D = sensitivity × min(1, rain ÷ (2 × threshold)); below it, "
         "D = sensitivity × 0.1 × rain ÷ threshold. Sensitivity: drain 1.0, road in a flood zone 0.7, other road 0.3, "
         "water line and building 0.2, streetlight 0.05."),
        ("Q, equity boost (0–1)", "For each zone, risk percentile (mean PoF × CoF of its assets) minus complaint percentile "
         "(reports per asset), floored at zero. Every asset in the zone is multiplied by 1 + w_q·Q, capped at 1.25. "
         "Zones with Q above 0.25 are labelled silent wards."),
        ("Work package", "0/1 knapsack: maximise Σ priority × risk reduction (adjusted by the cost-efficiency weight) "
         "subject to cost ≤ budget, crew-days ≤ crews × days and a per-zone share of the budget, solved exactly with a mixed-integer solver under a "
         "3-second limit; greedy value-per-rupee is the fallback."),
        ("First-come-first-served baseline", "Open complaints funded in order of their first report until budget or crew time "
         "runs out. The multiplier is risk removed by this package divided by risk removed by that baseline."),
        ("Contribution bars", "Each factor's share of log(Priority). Because the score is a product, log-shares add up exactly."),
        ("Reason line", "Generated from a fixed template using the three largest contributions, so the same data always "
         "produces the same sentence."),
    ]
    for h, b in method:
        story.append(KeepTogether([_P(h, "h3"), _P(b, "body")]))
    story += [Spacer(1, 8 * mm),
              _P("Data: road, waterway and facility geometry from OpenStreetMap contributors (ODbL). Asset condition, "
                 "installation year, inspection history, costs and citizen reports are synthetic, seeded "
                 "deterministically (seed 42) for demonstration.", "muted")]

    doc.build(story)
    return buf.getvalue()
