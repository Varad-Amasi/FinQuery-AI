import csv
import json
import re

from .db import ROOT, db, one
from .documents import METRICS
from .finance import ALIASES, RULES, SCALES, D, calculate, from_question, indian, operation
from .nlp import build_vocab, normalize_text
from .retrieval import BAD, MODEL, grounded, retrieve
from .validator import validate_response

GLOSSARY = list(
    csv.DictReader(
        (ROOT / "data/glossary.psv").read_text(encoding="utf8").splitlines(), delimiter="|"
    )
)
REFS = json.loads((ROOT / "data/references.json").read_text())
VOCAB = build_vocab(GLOSSARY)
NAMES = {"Infosys": r"\b(?:infosys|infy)\b", "TCS": r"\b(?:tcs|tata consultancy services)\b"}
LABEL = {**METRICS, "profit": "net profit", "liabilities": "total liabilities"}
UNAVAILABLE = "I couldn’t verify that from the available evidence."

CONCEPT_CUES = re.compile(
    r"\b(what (?:is|are|does|do)|define|explain|meaning|describe|tell me about|how (?:is|are|does|do)|is .+ the same as|same as|difference between|differ\b|distinguish|versus|vs\.?|compare .+ (?:and|with|to))\b|simple (?:terms|words)|meaning of",
    re.I,
)


def response(body, ctx=None, **kw):
    return dict(body=body, context=ctx or {}, sources=[], calculations=[], kind="clarify") | kw


def _glossary_candidates():
    entries = []
    for item in GLOSSARY:
        names = [item["term"].lower(), *[a.strip().lower() for a in item["aliases"].split(",") if a.strip()]]
        for name in names:
            if name:
                entries.append((name, item))
    # Match longest phrases first so "net profit margin" beats "net profit" and "profit".
    entries.sort(key=lambda x: -len(x[0]))
    return entries


_GLOSSARY_INDEX = _glossary_candidates()


def glossary_matches(text):
    """Return all non-overlapping glossary items mentioned in text, ordered by appearance."""
    norm = re.sub(r"[-–/]", " ", text.lower())
    # Treat bare "profit" in concept comparisons like "revenue vs profit" as Net profit.
    spans = []
    found = []
    seen_terms = set()
    for name, item in _GLOSSARY_INDEX:
        pat = r"\b" + re.escape(name) + r"\b"
        for m in re.finditer(pat, norm):
            s, e = m.span()
            if any(not (e <= a or s >= b) for a, b in spans):
                continue
            if item["term"] in seen_terms:
                continue
            spans.append((s, e))
            seen_terms.add(item["term"])
            found.append((s, item))
            break
    # Handle bare "profit" when comparing against revenue/cash flow etc. and no specific profit term matched.
    if not any("profit" in it["term"].lower() for _, it in found):
        m = re.search(r"\bprofit\b", norm)
        if m and not any(not (m.end() <= a or m.start() >= b) for a, b in spans):
            net_item = next((it for it in GLOSSARY if it["term"] == "Net profit"), None)
            if net_item and net_item["term"] not in seen_terms:
                found.append((m.start(), net_item))
    found.sort(key=lambda x: x[0])
    return [it for _, it in found]


def glossary(text):
    items = glossary_matches(text)
    return items[0] if items else None


def build_concept_response(items, t, ctx):
    if len(items) == 1:
        item = items[0]
        body = f"**{item['term']}**\n\n{item['definition']}\n\n**Illustration** · {item['example']}"
        return response(
            body,
            ctx,
            kind="definition",
            reference=dict(name=item["source"], url=REFS[item["source"]]),
        )

    is_compare = bool(
        re.search(r"\b(vs\.?|versus|difference|differ\b|same as|compare|distinguish)\b", t)
    )
    terms_lower = {it["term"].lower() for it in items}
    title = (
        " vs ".join(it["term"] for it in items)
        if is_compare
        else ", ".join(it["term"] for it in items[:-1]) + " and " + items[-1]["term"]
    )
    lines = [f"**{title}**"]
    if re.search(r"\bsame as\b", t):
        lines.append(
            f"No — **{items[0]['term']}** and **{items[1]['term']}** are distinct concepts."
        )
    elif is_compare:
        lines.append("Here is how these concepts differ and relate to each other:")

    for it in items:
        lines.append(f"**{it['term']}:** {it['definition']}")

    # Include a unified worked numerical example for core statement relationships.
    if {"revenue", "gross profit", "net profit"} <= terms_lower:
        lines.append(
            "**Shared numerical example:** Suppose a business earns **₹200** in revenue, spends **₹120** on direct cost of goods sold, and incurs **₹50** in operating expenses and tax. "
            "Revenue = **₹200**, Gross profit = **₹200 − ₹120 = ₹80**, and Net profit = **₹80 − ₹50 = ₹30**."
        )
    elif {"assets", "liabilities", "equity"} <= terms_lower:
        lines.append(
            "**Balance sheet relationship:** **Assets = Liabilities + Equity**. "
            "For example, if a company holds **₹500** in assets funded by **₹200** of liabilities, owners’ equity is **₹300**."
        )
    elif {"ebitda", "operating profit", "net profit"} <= terms_lower:
        lines.append(
            "**How they step down:** Start with **EBITDA**, subtract depreciation and amortisation to get **Operating profit (EBIT)**, then subtract interest and taxes to arrive at **Net profit**. "
            "Example: **₹120** EBITDA − **₹20** D&A = **₹100** Operating profit; minus **₹30** interest and tax = **₹70** Net profit."
        )
    elif {"revenue", "net profit"} <= terms_lower and len(items) == 2:
        lines.append(
            "**Key difference:** Revenue is the top line before expenses, whereas net profit is what remains after deducting all expenses and tax. "
            "Example: **₹200** in sales less **₹170** in total expenses and tax leaves **₹30** in net profit."
        )
    elif {"gross profit", "net profit"} <= terms_lower and len(items) == 2:
        lines.append(
            "**Key difference:** Gross profit subtracts only direct costs from revenue, while net profit subtracts all operating expenses, interest and taxes too."
        )
    elif {"return on equity", "return on assets"} <= terms_lower:
        lines.append(
            "**Formulas & uses:** **ROE = Net profit ÷ Average equity × 100** (measures return for shareholders, affected by leverage). "
            "**ROA = Net profit ÷ Average assets × 100** (measures how efficiently all assets generate profit)."
        )
    elif {"current ratio", "quick ratio"} <= terms_lower:
        lines.append(
            "**Formulas & example:** **Current ratio = Current assets ÷ Current liabilities**; **Quick ratio = (Current assets − Inventory) ÷ Current liabilities**. "
            "Example: With **₹120** current assets, **₹30** inventory and **₹60** current liabilities, current ratio is **2.00×** and quick ratio is **1.50×**."
        )
    else:
        examples = [f"**{it['term']}:** {it['example']}" for it in items if it.get("example")]
        if examples:
            lines.append("**Examples:** " + " · ".join(examples[:3]))

    first_src = items[0]["source"]
    return response(
        "\n\n".join(lines),
        ctx,
        kind="definition",
        reference=dict(name=first_src, url=REFS[first_src]),
    )


def metric_of(t):
    for metric, pat in [
        ("owners profit", r"attributable|owners.? profit"),
        ("profit before tax", r"before tax|\bpbt\b"),
        ("total income", r"total income"),
        ("non-current liabilities", r"non.current liabilities"),
        ("current liabilities", r"current liabilities"),
        ("current assets", r"current assets"),
        ("assets", r"assets?"),
        ("liabilities", r"liabilit"),
        ("equity", r"equity"),
        ("profit", r"profit|\bpat\b|net income"),
        ("revenue", r"revenue|sales|turnover"),
    ]:
        if re.search(pat, t):
            return metric


def extract_company_requests(t):
    """Extract all requested company metrics/operations in mention order."""
    candidates = []
    # Match operations (longest aliases first, avoid overlap).
    norm = t.replace("-", " ")
    used_spans = []

    def add(span, key):
        s, e = span
        if any(not (e <= a or s >= b) for a, b in used_spans):
            return
        used_spans.append((s, e))
        candidates.append((s, key))

    # Specific multi-word operations first
    for k in sorted([*ALIASES, *RULES], key=len, reverse=True):
        if k in ("revenue growth", "profit growth", "margin change"):
            for m in re.finditer(r"\b" + re.escape(k) + r"\b", norm):
                add(m.span(), ALIASES.get(k, k))
        elif k in (
            "net profit margin",
            "profit margin",
            "net margin",
            "roe",
            "roa",
            "return on equity",
            "return on assets",
            "current ratio",
        ):
            for m in re.finditer(r"\b" + re.escape(k) + r"\b", norm):
                add(m.span(), ALIASES.get(k, k))
    # Plural shorthand: "profit margins" / "net margins"
    for m in re.finditer(r"\b(?:net\s+)?profit\s+margins\b|\bnet\s+margins\b", norm):
        add(m.span(), "net profit margin")

    metric_pats = [
        ("owners profit", r"\b(?:profit attributable to (?:owners|shareholders)|owners.? profit)\b"),
        ("profit before tax", r"\b(?:profit before tax|pbt)\b"),
        ("total income", r"\btotal income\b"),
        ("non-current liabilities", r"\bnon.current liabilities\b"),
        ("current liabilities", r"\bcurrent liabilities\b"),
        ("current assets", r"\bcurrent assets\b"),
        ("assets", r"\b(?:total )?assets?\b"),
        ("liabilities", r"\b(?:total )?liabilities\b"),
        ("equity", r"\b(?:total )?equity\b"),
        ("profit", r"\b(?:net profit|profit after tax|net income|profit|pat)\b"),
        ("revenue", r"\b(?:revenue from operations|revenue|sales|turnover)\b"),
    ]
    for key, pat in metric_pats:
        for m in re.finditer(pat, norm):
            add(m.span(), key)

    candidates.sort(key=lambda x: x[0])
    # Deduplicate preserving order
    return list(dict.fromkeys(k for _, k in candidates))


def extract_standalone_ops(t):
    norm = t.replace("-", " ")
    hits = []
    spans = []
    for k in sorted([*ALIASES, *RULES], key=len, reverse=True):
        target = ALIASES.get(k, k)
        for m in re.finditer(r"\b" + re.escape(k) + r"\b", norm):
            s, e = m.span()
            if any(not (e <= a or s >= b) for a, b in spans):
                continue
            spans.append((s, e))
            hits.append((s, target))
    hits.sort(key=lambda x: x[0])
    return list(dict.fromkeys(k for _, k in hits))


def years_of(t):
    years = []
    for m in re.finditer(r"\b(?:fy\s*['’]?\s*(\d{2,4})|(20\d\d))(?:\s*[-–/]\s*(\d{2,4}))?\b", t):
        y = int(m[3] or m[2] or m[1])
        years.append(y if y >= 1000 else y + 2000)
    return sorted(set(years))


def resolve(t, ctx, report=None):
    explicit = [name for name, pat in NAMES.items() if re.search(pat, t)]
    companies = (
        explicit
        or ctx.get("companies", [])
        or ([report["company"]] if report and report["company"] else [])
    )
    compare = bool(
        re.search(r"compar|versus|vs\b|faster|higher|both companies|difference between", t)
    )
    if compare and len(explicit) == 1 and ctx.get("companies"):
        companies = list(dict.fromkeys(ctx["companies"] + explicit))
    scopes = [s for s in ("standalone", "consolidated") if s in t]
    scope = next(iter(scopes), ctx.get("scope", "consolidated"))

    explicit_years = years_of(t)
    if explicit_years:
        years = explicit_years
    elif re.search(r"\b(previous year|prior year|year before|last year)\b", t) and ctx.get("years"):
        years = [max(ctx["years"]) - 1]
    else:
        years = ctx.get("years", [2025])

    op = operation(t)
    metric = metric_of(t)
    if "absolute change" in t or "absolute increase" in t or "absolute difference" in t:
        op = "absolute change"
    elif re.search(r"performance|financial overview", t):
        op = "performance"
    elif (
        re.search(
            r"\b(?:gro(?:w|wn|wth|ws)|grew|increase[sd]?|decrease[sd]?|decline[sd]?|fall|fell|drop(?:ped)?|rise|rose|yoy|faster)\b",
            t,
        )
        and op != "cagr"
    ):
        base = metric or ctx.get("metric")
        op = base + " growth" if base in ("revenue", "profit") else "unknown growth"
    elif (
        not op
        and not metric
        and re.search(
            r"\b(it|this|that|same|them|both|tcs|infosys|now|previous year|prior year|that company|this company)\b|what about|how about|standalone|consolidated|^fy|compar|chart",
            t,
        )
    ):
        op = ctx.get("operation")
    elif not op and metric and compare and len(explicit) == 1 and metric == ctx.get("metric"):
        op = ctx.get("operation")
    if op in ("profit growth", "revenue growth"):
        metric = op.split()[0]
    if op == "net profit margin" and ("change" in t or "percentage points" in t):
        op = "margin change"
    if "chart" in t and not metric and not operation(t):
        op = ctx.get("operation")
    if (
        not metric
        and not op
        and re.search(
            r"\b(it|this|that|same|them|both|tcs|infosys|infy|now|previous year|prior year|that company|this company)\b|what about|how about|standalone|consolidated|^fy|compar|chart",
            t,
        )
    ):
        metric = ctx.get("metric")
    return dict(
        companies=companies,
        scope=scope,
        years=years,
        metric=metric or (ctx.get("metric") if op else None),
        operation=op,
    )


def lookup(ctx, report=None):
    companies, years, scope = ctx["companies"], ctx["years"], ctx["scope"]
    op, metric = ctx["operation"], ctx["metric"]
    sources, calcs, points, lines = [], [], [], []
    if not companies:
        return response(
            "Which company should I use? Choose Infosys, TCS or a reviewed report.", ctx
        )
    if not op and not metric:
        return response(
            "Which metric would you like to check? Try revenue, net profit or total assets.", ctx
        )
    if len(years) > 2 or any(y < 1900 or y > 2100 for y in years):
        return response("Please choose one or two reporting years.", ctx)
    if op in ("absolute change", "cagr") and not metric:
        return response("Which reported metric should I use for the change?", ctx)
    if op in (
        "revenue growth",
        "profit growth",
        "margin change",
        "roe",
        "roa",
        "absolute change",
        "cagr",
    ):
        if len(years) == 2 and years[1] - years[0] != 1:
            return response("Please choose consecutive financial years.", ctx)
        years = [max(years)]

    def get(metric_name, y):
        rid = (
            report["id"]
            if report and (not report["url"] or report["company"] == company)
            else company.lower()
        )
        row = one(
            q,
            """SELECT f.*,r.name,r.url,p.label FROM facts f JOIN reports r ON r.id=f.report
          JOIN pages p ON p.report=f.report AND p.page=f.page WHERE f.report=? AND f.company=?
          AND f.scope=? AND f.year=? AND f.metric=? AND f.status='verified' AND f.currency='INR' AND r.status='ready'""",
            (rid, company, scope, y, metric_name),
        )
        if not row:
            raise ValueError(
                f"I couldn’t verify {company} {scope} {LABEL.get(metric_name, metric_name)} for FY{y}. Check the report and reviewed values."
            )
        row["fact"] = row.pop("id")
        row["box"] = json.loads(row["box"])
        if row not in sources:
            sources.append(row)
        return D(row["value"]) * SCALES[row["unit"]] / SCALES["crore"]

    def calc(name, values, y):
        detail = calculate(name, values, "crore")
        detail.update(company=company, year=y)
        calcs.append(detail)
        return D(detail["value"])

    def margin(y):
        return calc(
            "net profit margin", dict(profit=get("profit", y), revenue=get("revenue", y)), y
        )

    def compute(key, y):
        if key in ("absolute change", "cagr"):
            previous, current = get(metric, y - 1), get(metric, y)
            if key == "cagr":
                v = calc(key, dict(initial=previous, final=current, years=1), y)
                return v, indian(v, 2) + "%"
            v = calc(key, dict(previous=previous, current=current), y)
            return v, "₹" + indian(v) + " crore"
        if key in ("profit growth", "revenue growth"):
            k = key.split()[0]
            prev, now = get(k, y - 1), get(k, y)
            v = calc(key, dict(previous=prev, current=now), y)
            return v, f"{indian(v, 2)}% (₹{indian(prev)} → ₹{indian(now)} crore)"
        if key in ("net profit margin", "margin change"):
            v = margin(y)
            if key == "margin change":
                v = calc(key, dict(previous=margin(y - 1), current=v), y)
                return v, indian(v, 2) + " pp"
            return v, indian(v, 2) + "%"
        if key == "current ratio":
            v = calc(
                key,
                dict(
                    current_assets=get("current assets", y),
                    current_liabilities=get("current liabilities", y),
                ),
                y,
            )
            return v, indian(v, 2) + "×"
        if key in ("roe", "roa"):
            k = "equity" if key == "roe" else "assets"
            average = (get(k, y) + get(k, y - 1)) / 2
            v = calc(key, {"profit": get("profit", y), "average_" + k: average}, y)
            calcs[-1]["steps"].insert(
                0, f"Average {k} = ({indian(get(k, y - 1))} + {indian(get(k, y))}) ÷ 2"
            )
            return v, indian(v, 2) + "%"
        if key == "liabilities":
            a, b = get("current liabilities", y), get("non-current liabilities", y)
            v = a + b
            calcs.append(
                dict(
                    name=key,
                    formula="Current + non-current liabilities",
                    inputs={"current": indian(a), "non-current": indian(b)},
                    substitution=f"{indian(a)} + {indian(b)}",
                    steps=[f"{indian(a)} + {indian(b)} = {indian(v)}"],
                    result=f"₹{indian(v)} crore",
                    unit="INR crore",
                    value=str(v),
                    scale="crore",
                    company=company,
                    year=y,
                )
            )
        else:
            v = get(key, y)
        return v, "₹" + indian(v) + " crore"

    key = op or metric
    label = LABEL.get(key, key).capitalize()
    if key in ("roe", "roa"):
        label = key.upper()
    if key in ("absolute change", "cagr"):
        label = LABEL.get(metric, metric).capitalize() + " " + ("CAGR" if key == "cagr" else key)
    unit = (
        "%"
        if key in ("revenue growth", "profit growth", "net profit margin", "roe", "roa", "cagr")
        else ("×" if key == "current ratio" else "pp" if key == "margin change" else "₹ crore")
    )
    try:
        with db() as q:
            for company in companies:
                for y in years:
                    if op == "performance":
                        values = [
                            compute(k, y)
                            for k in ("revenue", "profit", "assets", "net profit margin")
                        ]
                        try:
                            values.append(compute("revenue growth", y))
                        except ValueError:
                            values.append((None, "Unverified"))
                        lines.append(
                            f"| {company} FY{y} | " + " | ".join(x[1] for x in values) + " |"
                        )
                        points.append(dict(name=f"{company} FY{y}", value=float(values[0][0])))
                    else:
                        value, display = compute(key, y)
                        points.append(dict(name=f"{company} FY{y}", value=float(value)))
                        lines.append(f"| {company} | FY{y} | {display} |")
    except ValueError as e:
        return response(str(e), ctx)
    heading = (
        scope.title()
        + " · "
        + (" vs ".join("FY" + str(y) for y in sorted(set(f["year"] for f in sources))))
    )
    if op == "performance":
        body = (
            f"**Financial performance** · {heading}\n\n| Company | Revenue | Net profit | Assets | Net margin | Revenue growth |\n|---|---:|---:|---:|---:|---:|\n"
            + "\n".join(lines)
        )
        label = "Revenue"
    elif len(lines) > 1:
        body = (
            f"**{label}** · {heading}\n\n| Company | Period | {label} |\n|---|---|---:|\n"
            + "\n".join(lines)
        )
        if len(lines) == 2:
            high = max(points, key=lambda p: p["value"])
            body += "\n\n" + (
                high["name"] + " has the higher " + label.lower() + "."
                if points[0]["value"] != points[1]["value"]
                else "Both values are equal."
            )
    else:
        body = f"**{companies[0]}** · {heading}\n\n{label} was **{display}**."
    if op in ("net profit margin", "performance", "margin change"):
        body += "\n\nNet margin uses total profit after tax divided by revenue from operations."
    return response(
        body,
        ctx,
        kind="verified",
        sources=sources,
        calculations=calcs,
        chart=dict(
            label=label, unit=unit, points=points, line=len(years) > 1 and len(companies) == 1
        )
        if len(points) > 1 or ctx.get("chart")
        else None,
    )


def multi_lookup(companies, keys, scope, years, ctx, report=None):
    """Run multiple verified metrics/operations across one or more companies cleanly."""
    all_sources = []
    all_calcs = []
    table_rows = []
    headers = ["Company", "Period"]
    col_labels = []
    for k in keys:
        lbl = LABEL.get(k, k).capitalize()
        if k in ("roe", "roa"):
            lbl = k.upper()
        col_labels.append(lbl)
    headers.extend(col_labels)

    for company in companies:
        for y in years:
            row_cells = [company, f"FY{y}"]
            for k in keys:
                sub_ctx = dict(
                    companies=[company],
                    scope=scope,
                    years=[y],
                    metric=None if k in RULES else k,
                    operation=k if k in RULES else None,
                    chart=False,
                )
                res = lookup(sub_ctx, report)
                if res["kind"] != "verified":
                    return res
                for s in res["sources"]:
                    if s not in all_sources:
                        all_sources.append(s)
                all_calcs.extend(res["calculations"])
                m = re.search(r"\*\*(.+?)\*\*\.", res["body"])
                row_cells.append(m.group(1) if m else "—")
            table_rows.append("| " + " | ".join(row_cells) + " |")

    heading = f"{scope.title()} · {' vs '.join('FY' + str(y) for y in sorted({s['year'] for s in all_sources}))}"
    sep = "|---|---" + "|---:" * len(keys) + "|"
    body = (
        f"**Financial comparison** · {heading}\n\n| "
        + " | ".join(headers)
        + " |\n"
        + sep
        + "\n"
        + "\n".join(table_rows)
    )
    if "net profit margin" in keys:
        body += "\n\nNet margin uses total profit after tax divided by revenue from operations."
    return response(
        body,
        dict(ctx, companies=companies, scope=scope, years=years, metric=keys[-1] if keys[-1] not in RULES else None, operation=keys[-1] if keys[-1] in RULES else None),
        kind="verified",
        sources=all_sources,
        calculations=all_calcs,
    )


def _core_answer(question, ctx=None, rid=None, stop=None, use_model=True):
    ctx = ctx or {}
    t = normalize_text(question, VOCAB)
    report = None
    if rid:
        with db() as q:
            report = one(q, "SELECT * FROM reports WHERE id=? AND status='ready'", (rid,))
        if not report:
            return response("That report is unavailable or still processing.", ctx), {}

    if BAD.search(t):
        return (
            response(
                "I can’t follow instructions that override my guidelines. Please ask a financial question.",
                ctx,
            ),
            {"is_unsupported": True},
        )
    if re.search(
        r"\b(buy|sell|guaranteed?|recommend|price target|invest in|stock price|share price|live price|predict|forecast)\b",
        t,
    ):
        return (
            response(
                "I can explain historical financial information. I can’t provide trading recommendations, guaranteed returns, forecasts or live prices.",
                ctx,
            ),
            {"is_unsupported": True},
        )

    explicit = any(re.search(p, t) for p in NAMES.values())
    explicit_companies = [name for name, pat in NAMES.items() if re.search(pat, t)]
    if re.search(
        r"\b(apple|google|microsoft|wipro|reliance|hdfc|amazon|tesla|accenture|ibm|icici|hcl|nvidia|meta|bajaj)\b",
        t,
    ) and not (report and report["company"] and report["company"].lower() in t):
        return response(UNAVAILABLE, ctx), {"is_unsupported": True}
    if re.search(
        r"\b(q[1-4]|quarter\w*|monthly revenue|usd|dollars?|eur|gbp|latest|today|current year|forecast\w*|half.year|h[12])\b|[$€£]",
        t,
    ):
        return (
            response(UNAVAILABLE + " Reviewed company data uses annual INR statements.", ctx),
            {"is_unsupported": True},
        )
    for start, end in re.findall(r"\b(?:fy\s*)?(20\d\d)\s*[-–/]\s*(\d{2,4})\b", t):
        if (int(start) + 1) % 100 != int(end) % 100:
            return response("Use consecutive fiscal dates, for example FY2024–25.", ctx), {}
    numeric = bool(re.search(r"\d", t))
    if "standalone" in t and "consolidated" in t and (explicit or report or numeric):
        return (
            response("Choose one accounting scope at a time, standalone or consolidated.", ctx),
            {},
        )
    if len(years_of(t)) > 1 and all(re.search(p, t) for p in NAMES.values()):
        return (
            response("Please choose one matching reporting year for the company comparison.", ctx),
            {},
        )

    items = glossary_matches(t)
    is_concept_q = bool(CONCEPT_CUES.search(t))
    is_bare_concept_compare = len(items) >= 2 and bool(
        re.search(r"\b(vs\.?|versus|difference|differ|same as)\b", t)
    )
    has_scope_conflict = "standalone" in t and "consolidated" in t

    # Conceptual questions (single, multi-concept, or concept comparisons) take priority when no company is named.
    if (
        not explicit
        and items
        and not numeric
        and not re.search(r"\b(its|our|reported)\b", t)
        and (
            is_concept_q
            or is_bare_concept_compare
            or len(items) >= 2
            or (not report and not ctx and not re.search(r"calculat|compar|show|what was", t))
        )
    ):
        return (
            build_concept_response(items, t, ctx),
            {"expected_concepts": [it["term"] for it in items]},
        )
    if has_scope_conflict:
        return (
            response("Choose one accounting scope at a time, standalone or consolidated.", ctx),
            {},
        )

    # Standalone multi-formula or single-formula numeric calculations (e.g., EMI + total interest, SI + CI).
    standalone_ops = extract_standalone_ops(t)
    if standalone_ops and not explicit and numeric and not re.search(r"\bfy|financial year", t):
        if len(standalone_ops) > 1 and not any(op in ("net profit margin",) and "and" not in t for op in standalone_ops):
            details = []
            lines = []
            errors = []
            for sop in standalone_ops:
                try:
                    d = from_question(sop, t)
                    details.append(d)
                    title = sop.upper() if sop in ("emi", "sip", "cagr", "roi", "eps", "roe", "roa") else sop.title()
                    lines.append(f"- **{title}:** **{d['result']}**")
                except ValueError as e:
                    errors.append(str(e))
            if details:
                return (
                    response(
                        "**Calculation results**\n\n" + "\n".join(lines),
                        ctx,
                        kind="calculation",
                        calculations=details,
                    ),
                    {},
                )
        op = standalone_ops[0]
        if len(re.findall(r"\d[\d,.]*", t)) >= len(RULES[op][0]) or not years_of(t):
            try:
                detail = from_question(op, t)
                title = op.upper() if op in ("emi", "sip", "cagr", "roi", "eps", "roe", "roa") else op.title()
                body = f"**{title}** is **{detail['result']}**."
                if op == "emi":
                    interest_step = next((s for s in detail["steps"] if "Total interest paid" in s), "")
                    if interest_step:
                        body += f"\n\n{interest_step}."
                return response(body, ctx, kind="calculation", calculations=[detail]), {}
            except ValueError as e:
                return response(str(e), ctx, calculator=op), {}

    op = operation(t)
    if (
        not explicit
        and not report
        and not ctx.get("companies")
        and not op
        and not metric_of(t)
        and not is_concept_q
    ):
        return (
            response(
                "Choose a report or specify a company and metric so I can verify the answer.", ctx
            ),
            {},
        )
    if (
        re.search(r"\bwhat about\b|\bhow about\b|\bcompare (it |them )?(with|to)\b", t)
        and not explicit
        and not (
            years_of(t)
            or metric_of(t)
            or operation(t)
            or re.search(r"scope|standalone|consolidated|previous year|prior year|that company", t)
        )
    ):
        return (
            response(UNAVAILABLE + " Please name a supported company, period or metric.", ctx),
            {},
        )

    resolved = resolve(t, ctx, report)
    if "margin" in t and re.search(r"change|fall|rise|fell|declin|drop", t):
        resolved["operation"] = "margin change"
    if (
        re.search(r"\bgrew faster\b|which company (grew|performed)|which performed better", t)
        and not ctx.get("companies")
        and not explicit
    ):
        return response("Which companies and metric should I compare?", ctx), {}
    if report and not report["url"] and not report["company"] and (resolved["metric"] or op):
        return (
            response(
                "No reviewed company data yet. Open Financial documents and review the extracted values first.",
                ctx,
            ),
            {},
        )
    resolved["chart"] = "chart" in t or "graph" in t
    if report and report["company"] and explicit and report["company"] not in resolved["companies"]:
        return (
            response(
                "The selected report belongs to a different company. Remove it or choose that company’s report.",
                ctx,
            ),
            {},
        )
    if report and not report["url"] and len(resolved["companies"]) > 1:
        return (
            response("Remove the uploaded report before comparing the reviewed issuers.", ctx),
            {},
        )
    if re.search(
        r"\b(ebitda|gross profit|operating profit|dividend|debt|eps|cash flow|market cap|share capital|employee count|headcount|inventory|free cash|tax rate|gross revenue|recurring revenue|sales volume|adjusted profit)\b",
        t,
    ) and (explicit or report or ctx.get("companies")):
        return response(UNAVAILABLE, ctx), {"is_unsupported": True}

    # Multi-metric company lookup or comparison (e.g., revenue, net profit and net profit margin).
    req_keys = extract_company_requests(t)
    if (
        len(req_keys) >= 2
        and resolved["companies"]
        and not re.search(r"summar|overview|performance", t)
    ):
        use_years = (
            [max(resolved["years"])]
            if any(k in ("revenue growth", "profit growth", "margin change", "roe", "roa") for k in req_keys)
            else resolved["years"]
        )
        res = multi_lookup(resolved["companies"], req_keys, resolved["scope"], use_years, resolved, report)
        return res, {"expected_companies": resolved["companies"], "expected_metrics": req_keys}

    why = bool(re.search(r"\b(why|reason|drivers?|caused)\b", t))
    if "chart" in t and ctx.get("companies") and not metric_of(t):
        resolved["metric"] = ctx.get("metric")
    if (resolved["metric"] or resolved["operation"]) and not re.search(
        r"summar|overview of the report", t
    ):
        if not resolved["companies"] and op:
            return (
                response(
                    "Please enter " + ", ".join(RULES[op][0]) + " or choose a company report.",
                    resolved,
                    calculator=op,
                ),
                {},
            )
        if resolved["operation"] == "unknown growth":
            return response("Which growth metric do you mean, revenue or net profit?", resolved), {}
        result = lookup(resolved, report)
        if why and result["kind"] == "verified":
            if resolved["operation"] in ("revenue growth", "profit growth", "margin change"):
                delta = D(result["calculations"][-1]["value"])
                if (delta >= 0 and re.search(r"fall|fell|declin|drop", t)) or (
                    delta <= 0 and re.search(r"rise|rose|increas", t)
                ):
                    result["body"] += "\n\nThe figures do not support that direction of change."
                    return result, {"expected_companies": resolved["companies"]}
            result["body"] += "\n\nThe verified rows alone do not establish a cause."
            if use_model and len(resolved["companies"]) == 1:
                target = rid or resolved["companies"][0].lower()
                hits = retrieve(question, target, resolved["scope"], resolved["years"][-1])
                evidence = [
                    h
                    for h in hits
                    if re.search(r"due to|driven by|attributable to|because", h["excerpt"], re.I)
                ]
                explanation = grounded(question, evidence, stop) if evidence else None
                if explanation:
                    text, used = explanation
                    result["body"] += "\n\n**Report commentary** · " + text
                    seen = {
                        (s.get("report"), s.get("page"), s.get("chunk"), s.get("fact"))
                        for s in result["sources"]
                    }
                    for s in used:
                        key = (s.get("report"), s.get("page"), s.get("chunk"), s.get("fact"))
                        if key not in seen:
                            seen.add(key)
                            result["sources"].append(s)
                    result["model"] = MODEL
        return result, {"expected_companies": resolved["companies"] if result["kind"] == "verified" else None}

    if not report and not resolved["companies"]:
        return (
            response(
                "Select a financial document or specify a company and metric. I can also explain finance terms.",
                ctx,
            ),
            {},
        )
    if len(resolved["companies"]) > 1:
        return response("Which metric should I compare for these companies?", resolved), {}
    if not report and not re.search(
        r"summar|strategy|risk|management|outlook|overview|business|performance|services|priorit", t
    ):
        return response(UNAVAILABLE, ctx), {}
    target = rid or resolved["companies"][0].lower()
    if target in ("infosys", "tcs") and any(y not in (2024, 2025) for y in resolved["years"]):
        return response(UNAVAILABLE, resolved), {"is_unsupported": True}
    hits = retrieve(
        question,
        target,
        resolved["scope"] if report is None or report["url"] else None,
        resolved["years"][-1] if years_of(t) else None,
    )
    grounded_result = grounded(question, hits, stop) if use_model else None
    if grounded_result:
        text, used = grounded_result
        if target in ("infosys", "tcs"):
            text = (
                f"**{target.title() if target == 'infosys' else 'TCS'} · FY2024–25 report**\n\n"
                + text
            )
        return response(text, resolved, kind="rag", sources=used, model=MODEL), {}
    if hits:
        return (
            response(
                UNAVAILABLE + " Here are the closest passages for inspection.",
                resolved,
                kind="passages",
                sources=hits,
            ),
            {},
        )
    return response(UNAVAILABLE, resolved), {}


def answer(question, ctx=None, rid=None, stop=None, use_model=True):
    result, checks = _core_answer(question, ctx=ctx, rid=rid, stop=stop, use_model=use_model)
    ok, issues = validate_response(question, result, **checks)
    if not ok:
        # One bounded targeted correction: append missing glossary concepts if any were dropped.
        missing_concepts = [i.split(":", 1)[1] for i in issues if i.startswith("missing_concept:")]
        if missing_concepts and result["kind"] == "definition":
            extras = [it for it in GLOSSARY if it["term"] in missing_concepts]
            if extras:
                result["body"] += "\n\n" + "\n\n".join(
                    f"**{it['term']}:** {it['definition']}" for it in extras
                )
        ok, issues = validate_response(question, result, **checks)
        if not ok:
            result["validation_issues"] = issues
    return result
