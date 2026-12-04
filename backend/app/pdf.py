"""F7 — Council justification PDF.

Rendered with ReportLab. WeasyPrint, the preferred HTML/CSS renderer, needs the Pango and
GTK native libraries, which are not reliably present on the Windows laptops this runs on, so
ReportLab is the renderer in use (DECISIONS.md 13 and 60). A4, IBM Plex embedded, ink only
apart from the five-step risk scale, page numbers and the package ID in every footer.

Every number comes from the stored work package, the override ledger and the policy versions:
the document can be regenerated later and will say the same thing.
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
from reportlab.pdfgen import canvas as rl_canvas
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
SOFT = colors.HexColor("#F1EEE7")
# Ink tones for the five factors: the only colour in the document is the risk scale.
FACTOR_TONES = {"condition": colors.HexColor("#1A1A17"), "consequence": colors.HexColor("#5A5850"),
                "evidence": colors.HexColor("#8E8B80"), "monsoon": colors.HexColor("#B9B5AA"),
                "equity": colors.HexColor("#DAD6CB")}
RISK_COLORS = [colors.HexColor(c) for c in ("#EFE6D2", "#E9C98B", "#DE9A4A", "#C2562A", "#8C1D18")]

SECTIONS = [
    "1. Package details", "2. Summary", "3. Selected work package", "4. Computed ranking and final ranking",
    "5. Risk factors and explanation", "6. Budget allocation", "7. Rainfall-based escalations", "8. Overrides",
    "9. Policy weights and version", "10. Methodology", "11. Sign-off",
]
SUMMARY_SECTIONS = [SECTIONS[i] for i in (0, 1, 2, 7)]
WEIGHT_LABEL = {"safety": "Safety (facilities within 200 m in CoF)", "flood": "Flood risk, w<sub>d</sub>",
                "evidence": "Citizen evidence, w<sub>e</sub>", "equity": "Equity, w<sub>q</sub> (boost capped at ×1.25)",
                "cost_efficiency": "Cost-efficiency preference in the optimizer",
                "rain_threshold_mm": "Heavy-rain threshold (mm/day)"}
WEIGHT_PLAIN = {"safety": "Safety", "flood": "Flood risk", "evidence": "Citizen evidence", "equity": "Equity",
                "cost_efficiency": "Cost-efficiency", "rain_threshold_mm": "Rain threshold (mm)"}

_registered = False


def _fonts():
    global _registered
    if _registered:
        return
    for name, file in (("Plex", "IBMPlexSans-Regular"), ("Plex-Medium", "IBMPlexSans-Medium"),
                       ("Plex-SemiBold", "IBMPlexSans-SemiBold"), ("Plex-Italic", "IBMPlexSans-Italic"),
                       ("PlexMono", "IBMPlexMono-Regular"), ("PlexMono-Medium", "IBMPlexMono-Medium")):
        pdfmetrics.registerFont(TTFont(name, str(FONTS / f"{file}.ttf")))
    pdfmetrics.registerFontFamily("Plex", normal="Plex", bold="Plex-SemiBold", italic="Plex-Italic", boldItalic="Plex-SemiBold")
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


S: dict[str, ParagraphStyle] = {}


def _styles():
    if S:
        return S
    base = dict(fontName="Plex", fontSize=9.2, leading=13.2, textColor=INK)
    S["body"] = ParagraphStyle("body", **base)
    S["small"] = ParagraphStyle("small", **{**base, "fontSize": 8, "leading": 11.2, "textColor": INK2})
    S["muted"] = ParagraphStyle("muted", **{**base, "fontSize": 7.8, "leading": 10.8, "textColor": MUTED})
    S["cell"] = ParagraphStyle("cell", **{**base, "fontSize": 8, "leading": 10.6})
    S["cellr"] = ParagraphStyle("cellr", **{**base, "fontSize": 8, "leading": 10.6, "alignment": TA_RIGHT})
    S["cellm"] = ParagraphStyle("cellm", **{**base, "fontSize": 7.8, "leading": 10.6, "fontName": "PlexMono"})
    S["title"] = ParagraphStyle("title", fontName="Plex-SemiBold", fontSize=24, leading=29, textColor=INK, spaceAfter=4)
    S["h2"] = ParagraphStyle("h2", fontName="Plex-SemiBold", fontSize=13, leading=17, textColor=INK, spaceBefore=2, spaceAfter=6)
    S["h3"] = ParagraphStyle("h3", fontName="Plex-Medium", fontSize=9.4, leading=13, textColor=INK, spaceBefore=8, spaceAfter=3)
    S["fig"] = ParagraphStyle("fig", fontName="Plex-SemiBold", fontSize=17, leading=20, textColor=INK)
    S["figlabel"] = ParagraphStyle("figlabel", fontName="Plex", fontSize=7.6, leading=10, textColor=MUTED)
    S["formula"] = ParagraphStyle("formula", fontName="Plex-Medium", fontSize=10.5, leading=15, textColor=INK)
    return S


def _P(text, style="cell"):
    return Paragraph(text, _styles()[style])


def _fmt_dt(v) -> str:
    d = datetime.fromisoformat(v) if isinstance(v, str) else v
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.astimezone(IST).strftime("%d %b %Y, %H:%M IST")


def _esc(s: str) -> str:
    return (s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


# ---------------------------------------------------------------- flowables
class StackBar(Flowable):
    """Factor shares in ink tones, condition darkest."""

    def __init__(self, contributions: dict, width=34 * mm, height=2.6 * mm):
        super().__init__()
        self.c, self.width, self.height = contributions, width, height

    def draw(self):
        x = 0
        for k, tone in FACTOR_TONES.items():
            w = self.width * max(0.0, self.c.get(k, 0))
            if w > 0:
                self.canv.setFillColor(tone)
                self.canv.rect(x, 0, w, self.height, stroke=0, fill=1)
                x += w


class Swatch(Flowable):
    def __init__(self, color, size=2.4 * mm):
        super().__init__()
        self.color, self.width, self.height = color, size, size

    def draw(self):
        self.canv.setFillColor(self.color)
        self.canv.setStrokeColor(colors.Color(0, 0, 0, alpha=0.15))
        self.canv.setLineWidth(0.3)
        self.canv.rect(0, 0, self.width, self.height, stroke=1, fill=1)


class Bars(Flowable):
    """Small horizontal bar chart (share of budget), with an optional cap line."""

    def __init__(self, rows: list[tuple[str, float]], width: float, cap: float | None = None, bar_h=3.2 * mm, gap=2.2 * mm):
        super().__init__()
        self.rows, self.width, self.cap, self.bar_h, self.gap = rows, width, cap, bar_h, gap
        self.label_w = 34 * mm
        self.height = len(rows) * (bar_h + gap) + (4 * mm if cap else 0)

    def draw(self):
        c = self.canv
        plot = self.width - self.label_w - 14 * mm
        y = self.height - self.bar_h - (4 * mm if self.cap else 0)
        for label, share in self.rows:
            c.setFont("Plex", 7.6)
            c.setFillColor(INK2)
            c.drawString(0, y + 0.7 * mm, label)
            c.setFillColor(SOFT)
            c.rect(self.label_w, y, plot, self.bar_h, stroke=0, fill=1)
            c.setFillColor(INK)
            c.rect(self.label_w, y, plot * min(1.0, share), self.bar_h, stroke=0, fill=1)
            c.setFillColor(INK2)
            c.drawRightString(self.width, y + 0.7 * mm, f"{share * 100:.0f} %")
            y -= self.bar_h + self.gap
        if self.cap:
            x = self.label_w + plot * self.cap
            c.setStrokeColor(INK)
            c.setDash(1.5, 1.5)
            c.setLineWidth(0.6)
            c.line(x, 0, x, self.height - 2.5 * mm)
            c.setDash()
            c.setFont("Plex", 7)
            c.setFillColor(INK)
            c.drawCentredString(x, self.height - 2 * mm, f"zone cap {self.cap * 100:.0f} %")


def _table(rows, widths, header=True, right=(), style_extra=()):
    t = Table(rows, colWidths=widths, repeatRows=1 if header else 0)
    st = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 3.5), ("RIGHTPADDING", (0, 0), (-1, -1), 3.5),
        ("TOPPADDING", (0, 0), (-1, -1), 3.2), ("BOTTOMPADDING", (0, 0), (-1, -1), 3.2),
        ("LINEBELOW", (0, 0), (-1, -1), 0.35, RULE),
    ]
    if header:
        st += [("FONTNAME", (0, 0), (-1, 0), "Plex-Medium"), ("FONTSIZE", (0, 0), (-1, 0), 7.4),
               ("TEXTCOLOR", (0, 0), (-1, 0), MUTED), ("LINEBELOW", (0, 0), (-1, 0), 0.7, INK)]
    for c in right:
        st.append(("ALIGN", (c, 0), (c, -1), "RIGHT"))
    t.setStyle(TableStyle(st + list(style_extra)))
    return t


def _figs(items: list[tuple[str, str]], cw: float):
    n = len(items)
    t = Table([[_P(a, "fig") for a, _ in items], [_P(b, "figlabel") for _, b in items]], colWidths=[cw / n] * n)
    t.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                           ("TOPPADDING", (0, 0), (-1, -1), 2), ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
                           ("LINEABOVE", (0, 0), (-1, 0), 0.7, INK), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    return t


def _index_cell(j: dict):
    t = Table([[Swatch(RISK_COLORS[j["risk_class"]]), _P(f"{j.get('index', round(j['priority']))}", "cellr"),
                _P(RISK_LABELS[j["risk_class"]], "small")]], colWidths=[3.4 * mm, 7 * mm, 14 * mm])
    t.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 1),
                           ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                           ("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
    return t


def _numbered_canvas(footer_left: str):
    class NumberedCanvas(rl_canvas.Canvas):
        """Two-pass page count so the footer can say "Page 3 of 9"."""

        def __init__(self, *a, **k):
            super().__init__(*a, **k)
            self._pages = []

        def showPage(self):
            self._pages.append(dict(self.__dict__))
            self._startPage()

        def save(self):
            total = len(self._pages)
            for st in self._pages:
                self.__dict__.update(st)
                W, _ = A4
                self.setStrokeColor(RULE)
                self.setLineWidth(0.5)
                self.line(18 * mm, 14 * mm, W - 18 * mm, 14 * mm)
                self.setFont("Plex", 7.4)
                self.setFillColor(INK2)
                self.drawString(18 * mm, 9.5 * mm, footer_left)
                self.drawRightString(W - 18 * mm, 9.5 * mm, f"Page {self._pageNumber} of {total}")
                super().showPage()
            super().save()

    return NumberedCanvas


# ---------------------------------------------------------------- document
def build_pdf(pkg: dict, ledger: list[dict], engine, versions: list[dict], variant: str = "full",
              verify: dict | None = None) -> bytes:
    """pkg is the stored work-package result; ledger is every ledger row (oldest first)."""
    _fonts()
    _styles()
    buf = io.BytesIO()
    W, H = A4
    margin = 18 * mm
    cw = W - 2 * margin
    full = variant != "summary"
    doc = BaseDocTemplate(buf, pagesize=A4, leftMargin=margin, rightMargin=margin, topMargin=16 * mm,
                          bottomMargin=20 * mm, title=f"InfraPath justification {pkg['id']}", author="InfraPath",
                          subject="Maintenance work package justification" if full else "Final work-package report")
    doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(margin, 20 * mm, cw, H - 36 * mm, id="f", leftPadding=0,
                                                             rightPadding=0, topPadding=0, bottomPadding=0)])])
    sel = pkg["selected"]
    tot, fc = pkg["totals"], pkg["fcfs"]
    pv = pkg.get("policy_version", pkg["weights_version"])
    rain = pkg["rain"]
    story: list = []

    # ------------------------------------------------------------ 1. cover
    zones_all = [z["name"] for z in engine.zones.values()] if engine else []
    zones_pkg = sorted({j["zone_name"] for j in sel})
    story += [Spacer(1, 8 * mm), _P("For council record" if full else "Final work-package report", "small"),
              Spacer(1, 2 * mm),
              _P("Maintenance work package:<br/>basis for selection" if full else "Final work-package report", "title"),
              _P(f"Package {pkg['id']}, prepared under policy v{pv}.", "body"), Spacer(1, 9 * mm),
              _P(SECTIONS[0], "h2")]
    meta = [
        ("Municipality", "Mangaluru (demonstration deployment)"),
        ("Demo zones covered", f"{', '.join(zones_all)}. Jobs selected in: {', '.join(zones_pkg) or 'none'}."),
        ("Package", pkg["id"]),
        ("Generated", _fmt_dt(pkg["generated_at"])),
        ("Prepared by", (pkg.get("actor_role") or "commissioner").capitalize()),
        ("Policy version", f"v{pv}"),
        ("Budget", inr(pkg["budget_inr"])),
        ("Crews × days", f"{pkg['crews']} crews × {pkg['days']} days = {pkg['crew_capacity']:g} crew-days"),
        ("Per-zone budget cap", f"{pkg.get('zone_cap_pct', 100):.0f} % of the budget"),
        ("Solver", f"{pkg['method']}, {pkg['solve_seconds']:.2f} s"),
    ]
    story.append(_table([[_P(a, "muted"), _P(_esc(b), "cell")] for a, b in meta], [40 * mm, cw - 40 * mm], header=False))
    story += [Spacer(1, 6 * mm), _P("Demo data: OSM geography + synthetic condition records. The demo zones are not "
                                    "official ward boundaries. Every figure is computed from the stored package, the "
                                    "override ledger and the policy version named above.", "muted"), PageBreak() if full else Spacer(1, 6 * mm)]

    # ------------------------------------------------------------ 2. summary
    mult = pkg.get("multiplier")
    story += [_P(SECTIONS[1], "h2"), _figs([
        (str(tot["jobs"]), "Jobs selected"),
        (f"{inr(tot['cost_inr'])}", f"Committed of {inr(pkg['budget_inr'])}"),
        (f"{tot['crew_days']:g} / {pkg['crew_capacity']:g}", "Crew-days used / available"),
        (f"{tot['risk_removed']:,.1f}", "Risk removed (Σ priority × reduction)"),
    ], cw), Spacer(1, 5 * mm)]
    rows = [["", "This package", "First-come-first-served"],
            [_P("Jobs", "cell"), _P(str(tot["jobs"]), "cellr"), _P(str(fc["jobs"]), "cellr")],
            [_P("Cost", "cell"), _P(inr(tot["cost_inr"]), "cellr"), _P(inr(fc["cost_inr"]), "cellr")],
            [_P("Crew-days", "cell"), _P(f"{tot['crew_days']:g}", "cellr"), _P(f"{fc['crew_days']:g}", "cellr")],
            [_P("Risk removed", "cell"), _P(f"{tot['risk_removed']:,.1f}", "cellr"), _P(f"{fc['risk_removed']:,.1f}", "cellr")]]
    story.append(_table(rows, [50 * mm, 45 * mm, 50 * mm], right=(1, 2)))
    story += [Spacer(1, 3 * mm), _P(
        (f"With the same budget and crews, funding complaints in the order they arrived removes "
         f"{fc['risk_removed']:,.1f} risk units; this package removes {tot['risk_removed']:,.1f}, "
         f"{mult:.2f} times as much." if mult else
         "No open complaints could be funded first-come-first-served with this budget, so there is no multiplier.")
        + " Both figures are computed from the same queue and budget when the package was generated.", "small")]
    if pkg.get("must_include"):
        story.append(_P(f"{len(pkg['must_include'])} job(s) were included because an override lifted them into the top "
                        f"of the queue: {', '.join(f'{a} ({o})' for a, o in pkg['must_include'].items())}.", "small"))
    story.append(PageBreak() if full else Spacer(1, 7 * mm))

    # ------------------------------------------------------------ 3. selected package
    story += [_P(SECTIONS[2], "h2"), _P("In queue order. Queue rank is the final city-wide rank after recorded overrides.",
                                        "small"), Spacer(1, 2 * mm)]
    rows = [["#", "Queue rank", "Asset", "Zone", "Type", "Index /100", "Cost", "Crew-days"]]
    for i, j in enumerate(sel, 1):
        tag = f"<br/><font size='6.8' color='#4A4A44'>Included by override {j['included_by']}</font>" if j.get("included_by") else ""
        rows.append([_P(str(i), "cellr"), _P(str(j["rank"]), "cellr"),
                     _P(f"<font name='PlexMono'>{j['asset_id']}</font>{tag}", "cell"), _P(_esc(j["zone_name"]), "cell"),
                     _P(TYPE_LABEL[j["type"]], "cell"), _index_cell(j), _P(inr(j["cost_inr"]), "cellr"),
                     _P(f"{j['crew_days']:g}", "cellr")])
    rows.append(["", "", _P("<b>Total</b>", "cell"), "", _P(f"{tot['jobs']} jobs", "cell"), "",
                 _P(f"<b>{inr(tot['cost_inr'])}</b>", "cellr"), _P(f"<b>{tot['crew_days']:g}</b>", "cellr")])
    story.append(_table(rows, [8 * mm, 15 * mm, 33 * mm, 30 * mm, 26 * mm, 27 * mm, 20 * mm, cw - 159 * mm],
                        right=(0, 1, 6, 7), style_extra=[("LINEABOVE", (0, -1), (-1, -1), 0.7, INK)]))
    story.append(PageBreak() if full else Spacer(1, 7 * mm))

    # ------------------------------------------------------------ 4. computed vs final
    if full:
        rk = pkg.get("ranking", [])
        by_comp = {r["computed_rank"]: r for r in rk}
        by_final = {r["final_rank"]: r for r in rk}
        n = min(25, max([0] + list(by_comp) + list(by_final)))
        story += [_P(SECTIONS[3], "h2"), _P(
            "Left: the order the score produces. Right: the order after recorded overrides. An override changes the "
            "order only; the computed score is never edited. Moved rows are marked with the ledger entry that moved "
            "them; ✓ marks jobs in this package.", "small"), Spacer(1, 2 * mm)]
        rows = [["Rank", "Computed order", "Index", "Final order after overrides", "Moved by", "In pkg"]]
        moved_rows = []
        for r in range(1, n + 1):
            a, b = by_comp.get(r), by_final.get(r)
            moved = bool(b and b["computed_rank"] != b["final_rank"])
            if moved:
                moved_rows.append(len(rows))
            arrow = ""
            if moved:
                d = b["computed_rank"] - b["final_rank"]
                arrow = f"{'↑' if d > 0 else '↓'}{abs(d)} from {b['computed_rank']}"
            rows.append([_P(str(r), "cellr"),
                         _P(f"<font name='PlexMono'>{a['asset_id']}</font>" if a else "", "cell"),
                         _P(str(a["index"]) if a else "", "cellr"),
                         _P((f"<b><font name='PlexMono-Medium'>{b['asset_id']}</font></b> <font color='#4A4A44'>{arrow}</font>"
                             if moved else f"<font name='PlexMono'>{b['asset_id']}</font>") if b else "", "cell"),
                         _P(b["override_id"] if moved and b.get("override_id") else "", "cellm"),
                         _P("✓" if b and b["in_package"] else "", "cell")])
        story.append(_table(rows, [12 * mm, 34 * mm, 14 * mm, 58 * mm, 24 * mm, cw - 142 * mm], right=(0, 2),
                            style_extra=[("BACKGROUND", (0, i), (-1, i), SOFT) for i in moved_rows]))
        story.append(PageBreak())

        # -------------------------------------------------------- 5. risk factors
        story += [_P(SECTIONS[4], "h2"),
                  _P("Priority = PoF × CoF × (1 + w<sub>e</sub>·E) × (1 + w<sub>d</sub>·D) × min(1.25, 1 + w<sub>q</sub>·Q);  "
                     "Priority index = Priority ÷ theoretical maximum × 100", "formula"), Spacer(1, 1 * mm)]
        legend = " ".join(f"<font color='#{FACTOR_TONES[k].hexval()[2:]}'>■</font> {k.capitalize()}" for k in FACTOR_TONES)
        story += [_P(f"Contribution shares (each factor's share of log-priority, adding to 100 %): {legend}", "small"),
                  Spacer(1, 2 * mm)]
        rows = [["Asset", "PoF", "CoF", "E", "D", "Q", "Index", "Cond. / Cons. / Evid. / Mons. / Eq. %", ""]]
        spans = []
        for j in sel:
            c = j["contributions"]
            pct = " / ".join(f"{round(c[k] * 100)}" for k in FACTOR_TONES)
            rows.append([_P(f"<font name='PlexMono-Medium'>{j['asset_id']}</font>", "cell"), _P(f"{j['pof']:.2f}", "cellr"),
                         _P(f"{j['cof']:.2f}", "cellr"), _P(f"{j['E']:.2f}", "cellr"), _P(f"{j['D']:.2f}", "cellr"),
                         _P(f"{j['Q']:.2f}", "cellr"), _P(str(j.get("index", round(j["priority"]))), "cellr"),
                         _P(pct, "cellr"), StackBar(c, width=26 * mm)])
            rows.append([_P(_esc(j["reason"]), "small"), "", "", "", "", "", "", "", ""])
            spans.append(("SPAN", (0, len(rows) - 1), (-1, len(rows) - 1)))
            spans.append(("LINEBELOW", (0, len(rows) - 2), (-1, len(rows) - 2), 0, colors.white))
            spans.append(("TOPPADDING", (0, len(rows) - 1), (-1, len(rows) - 1), 0))
        story.append(_table(rows, [24 * mm, 11 * mm, 11 * mm, 10 * mm, 10 * mm, 10 * mm, 12 * mm, 57 * mm, cw - 145 * mm],
                            right=(1, 2, 3, 4, 5, 6, 7), style_extra=spans + [("VALIGN", (8, 1), (8, -1), "MIDDLE")]))
        story.append(PageBreak())

        # -------------------------------------------------------- 6. budget allocation
        budget = pkg["budget_inr"] or 1
        cap = (pkg.get("zone_cap_pct") or 100) / 100
        story += [_P(SECTIONS[5], "h2"), _P(f"Share of the {inr(budget)} budget. No zone may take more than "
                                            f"{cap * 100:.0f} % unless an override forces a job in.", "small"),
                  _P("By zone", "h3")]
        bz = pkg.get("by_zone", [])
        story.append(_table([["Zone", "Committed", "Share of budget"]] +
                            [[_P(_esc(z["zone"]), "cell"), _P(inr(z["cost_inr"]), "cellr"), _P(f"{z['share'] * 100:.1f} %", "cellr")]
                             for z in bz], [70 * mm, 40 * mm, 40 * mm], right=(1, 2)))
        story += [Spacer(1, 3 * mm), Bars([(z["zone"], z["share"]) for z in bz], width=cw * 0.8, cap=cap if cap < 1 else None)]
        by_type = pkg.get("by_type") or []
        story += [_P("By asset type", "h3"),
                  _table([["Type", "Committed", "Share of budget"]] +
                         [[_P(TYPE_LABEL[t["type"]], "cell"), _P(inr(t["cost_inr"]), "cellr"), _P(f"{t['share'] * 100:.1f} %", "cellr")]
                          for t in by_type], [70 * mm, 40 * mm, 40 * mm], right=(1, 2)),
                  Spacer(1, 3 * mm), Bars([(TYPE_LABEL[t["type"]], t["share"]) for t in by_type], width=cw * 0.8)]
        story.append(PageBreak())

        # -------------------------------------------------------- 7. rainfall
        src = rain.get("source")
        days = rain.get("days") or []
        story += [_P(SECTIONS[6], "h2"),
                  _P(("<b>Simulated forecast</b> (demo mode): preset values replace the live forecast." if src == "simulated"
                      else f"Open-Meteo 3-day forecast, one per demo zone ({src}). {rain.get('note') or ''}"), "body"),
                  Spacer(1, 2 * mm)]
        story.append(_table([["Day", "Wettest zone", "Rain (mm)"]] +
                            [[_P(d["day"], "cell"), _P(_esc(d.get("zone") or "all zones"), "cell"), _P(f"{d['mm']:.0f}", "cellr")]
                             for d in days] or [["", "", ""]], [40 * mm, 60 * mm, 30 * mm], right=(2,)))
        thr = rain.get("threshold", 25)
        esc_sel = pkg.get("escalated_selected", [])
        story += [Spacer(1, 3 * mm), _P(
            f"Threshold {thr:.0f} mm/day (policy v{pv}). " +
            (f"Heavy rain is forecast ({rain['max_mm']:.0f} mm, {rain['max_day']}): {pkg.get('escalated_total', 0)} queued "
             f"drains and low-lying roads were escalated, {len(esc_sel)} of them in this package."
             if rain.get("active") else f"No day reaches the threshold (wettest {rain.get('max_mm', 0):.0f} mm), so no asset was escalated."),
            "body")]
        if esc_sel:
            qby = {j["asset_id"]: j for j in sel}
            story += [Spacer(1, 2 * mm), _table(
                [["Escalated job in package", "Type", "Zone", "D"]] +
                [[_P(f"<font name='PlexMono'>{a}</font>", "cell"), _P(TYPE_LABEL[qby[a]["type"]], "cell"),
                  _P(_esc(qby[a]["zone_name"]), "cell"), _P(f"{qby[a]['D']:.2f}", "cellr")] for a in esc_sel],
                [40 * mm, 40 * mm, 50 * mm, 20 * mm], right=(3,))]
        story += [Spacer(1, 3 * mm), _P("Rainfall forecast, not a flood prediction.", "muted"), PageBreak()]

    # ------------------------------------------------------------ 8. overrides
    sel_ids = {j["asset_id"] for j in sel}
    moved_ids = {r["asset_id"] for r in pkg.get("ranking", []) if r.get("override_id")}
    rel = [o for o in ledger if o["asset_id"] in sel_ids or o.get("package_id") == pkg["id"] or o["asset_id"] in moved_ids]
    story += [_P(SECTIONS[7], "h2"), _P(
        "Every ledger entry that touches a job in this package, moved a job in the ranking above, or names this "
        "package. The ledger is append-only: a reversal is a new entry. The hash prefix identifies each entry in the "
        "SHA-256 chain.", "small"), Spacer(1, 2 * mm)]
    if rel:
        rows = [["Entry", "When (IST)", "Asset", "Rank", "Reason", "Approver / by", "Hash"]]
        for o in rel:
            rows.append([_P(o["override_id"], "cellm"), _P(_fmt_dt(o["created_at"]).replace(" IST", ""), "cell"),
                         _P(f"<font name='PlexMono'>{o['asset_id']}</font>", "cell"),
                         _P(f"{o['original_rank']} → {o['new_rank']}", "cellr"), _P(_esc(o["reason"]), "cell"),
                         _P(f"{_esc(o['approver'])}<br/><font color='#77756C'>{o['actor_role'].capitalize()}, policy v{o['policy_version']}</font>", "cell"),
                         _P(o["entry_hash"][:10], "cellm")])
        story.append(_table(rows, [18 * mm, 24 * mm, 16 * mm, 13 * mm, cw - 132 * mm, 38 * mm, 23 * mm], right=(3,)))
    else:
        story.append(_P("No override touches this package. It follows the computed ranking.", "body"))
    if verify is not None:
        story += [Spacer(1, 2 * mm), _P(
            (f"Ledger verified when this document was generated: {verify['checked']} entries, chain intact."
             if verify["valid"] else f"Ledger verification FAILED at {verify.get('first_bad')}: an entry was altered."), "small")]

    if full:
        # -------------------------------------------------------- 9. policy
        story += [PageBreak(), _P(SECTIONS[8], "h2")]
        w = pkg["weights"]
        story.append(_table([["Setting", f"v{pv}"]] +
                            [[_P(WEIGHT_LABEL[k], "cell"), _P(f"{w.get(k, 0):.2f}" if k != "rain_threshold_mm" else f"{w.get(k, 25):.0f}", "cellr")]
                             for k in WEIGHT_LABEL], [cw - 35 * mm, 35 * mm], right=(1,)))
        cur = next((v for v in versions if v["version"] == pv), None)
        if cur:
            story += [Spacer(1, 3 * mm), _P(
                f"v{pv} saved by {_esc(cur['updated_by'])} on {_fmt_dt(cur['created_at'])}. Change from the previous "
                f"version: {cur['diff_text'] or 'none (initial policy)'}." + (f" Note: “{_esc(cur['note'])}”" if cur.get("note") else ""),
                "body")]
        story += [_P("Version history", "h3"),
                  _table([["Version", "Saved (IST)", "By", "Change"]] +
                         [[_P(f"v{v['version']}", "cellm"), _P(_fmt_dt(v["created_at"]), "cell"), _P(_esc(v["updated_by"]), "cell"),
                           _P(_esc(v["diff_text"] or v["note"] or "Initial policy"), "cell")] for v in reversed(versions[-8:])],
                         [18 * mm, 38 * mm, 32 * mm, cw - 88 * mm])]

        # -------------------------------------------------------- 10. methodology
        story += [PageBreak(), _P(SECTIONS[9], "h2"),
                  _P("Priority = PoF × CoF × (1 + w<sub>e</sub>·E) × (1 + w<sub>d</sub>·D) × min(1.25, 1 + w<sub>q</sub>·Q)", "formula"),
                  Spacer(1, 2 * mm)]
        method = [
            ("PoF, likelihood of failure (1–5)", "1 + 4 × (0.40 condition deficit + 0.15 damage severity from trusted citizen "
             "photos, or the condition survey where there is no photo + 0.15 age against design life + 0.15 days since "
             "inspection, capped at two years + 0.15 past failures, capped at five). A drain with PoF ≥ 4 adds 0.5 to "
             "the PoF of road segments within 30 m, capped at 5."),
            ("CoF, consequence of failure (1–5)", "1 + 4 × exposure × (0.1 + 0.9 × asset-type criticality). Exposure "
             "weighs road class or asset importance (0.30), population served (0.15), a hospital, school or market "
             "within 200 m (0.30 × the safety weight) and a flood-prone location (0.25), capped at 1."),
            ("E, citizen evidence (0–1)", "1 − exp(−Σ trust ÷ 3) over the asset's open cases. Each report's trust weighs "
             "GPS accuracy, a non-duplicate photo, severity confidence, reporter history and timing, so thirty copies "
             "of one complaint cannot outweigh one verified severe defect."),
            ("D, monsoon delay risk (0–1)", "From the zone's own 3-day forecast. At or above the threshold T, "
             "D = sensitivity × min(1, rain ÷ 2T); below it, sensitivity × 0.1 × rain ÷ T. Sensitivity: drain 1.0, "
             "road in a flood-prone zone 0.7, other road 0.3, water line and building 0.2, streetlight 0.05."),
            ("Q, equity (0–1)", "Zone risk percentile minus complaint percentile, floored at zero. The multiplier "
             "1 + w_q·Q is capped at 1.25: it corrects for silence and never outweighs condition or consequence."),
            ("Priority index (0–100)", "Priority ÷ its theoretical maximum (PoF = CoF = 5, E = D = Q = 1 under the "
             "policy weights) × 100. Risk bands: Low below 8, Moderate below 16, Elevated below 25, High below 85, "
             "Severe from 85."),
            ("Work package", "0/1 knapsack maximising Σ priority × risk reduction subject to cost ≤ budget, crew-days "
             "≤ crews × days and each zone ≤ the zone cap, solved exactly (CBC) with a 3-second limit; greedy "
             "priority-per-rupee is the fallback. Jobs an override lifts into the top 20 are included first while "
             "they fit. This package was solved by "
             + ("exact optimisation (CBC)" if str(pkg["method"]).startswith("exact") else "the greedy fallback")
             + f" in {pkg['solve_seconds']:.2f} s."),
            ("Overrides", "Change the final order only. Each is an append-only ledger entry with reason, approver, "
             "role, policy version and a SHA-256 hash chained to the previous entry."),
        ]
        for h, b in method:
            story.append(KeepTogether([_P(h, "h3"), _P(b, "body")]))
        story += [Spacer(1, 4 * mm), _P("Honesty notes", "h3"),
                  _P("Rainfall forecast, not a flood prediction. The cost-of-delay projection uses a configurable "
                     "risk-growth assumption, not a validated flood model.", "body"),
                  _P("Demo data: OSM geography + synthetic condition records. Road, waterway and facility geometry © "
                     "OpenStreetMap contributors (ODbL); condition, inspection, cost and citizen-report data are synthetic.",
                     "body")]

        # -------------------------------------------------------- 11. sign-off
        story += [CondPageBreak(70 * mm), Spacer(1, 6 * mm), _P(SECTIONS[10], "h2")]
        blank = "_" * 34
        rows = [["", "Name and designation", "Signature", "Date"],
                [_P("Reviewed by", "cell"), _P(blank, "cell"), _P(blank[:22], "cell"), _P(blank[:14], "cell")],
                [_P("Approved by", "cell"), _P(blank, "cell"), _P(blank[:22], "cell"), _P(blank[:14], "cell")]]
        t = _table(rows, [26 * mm, 70 * mm, 46 * mm, cw - 142 * mm],
                   style_extra=[("TOPPADDING", (0, 1), (-1, -1), 12), ("LINEBELOW", (0, 1), (-1, -1), 0, colors.white)])
        story.append(t)
        so = pkg.get("signoff")
        if so:
            when = datetime.fromisoformat(so["at"]).astimezone(IST).strftime("%d %b %Y, %H:%M IST")
            story += [Spacer(1, 4 * mm), _P(f"Signed off for council in InfraPath by the {_esc(so['by'])} on {when}"
                                            f"{', note: ' + _esc(so['note']) if so.get('note') else ''}.", "muted")]

    doc.build(story, canvasmaker=_numbered_canvas(f"InfraPath · Mangaluru · Package {pkg['id']}"))
    return buf.getvalue()
