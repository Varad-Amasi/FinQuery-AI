import csv
import json
import re

from .db import ROOT, db, one
from .documents import METRICS
from .finance import RULES, SCALES, D, calculate, from_question, indian, operation
from .retrieval import BAD, MODEL, grounded, retrieve

GLOSSARY = list(
    csv.DictReader(
        (ROOT / "data/glossary.psv").read_text(encoding="utf8").splitlines(), delimiter="|"
    )
)
REFS = json.loads((ROOT / "data/references.json").read_text())
NAMES = {"Infosys": r"\b(?:infosys|infy)\b", "TCS": r"\b(?:tcs|tata consultancy services)\b"}
LABEL = {**METRICS, "profit": "net profit", "liabilities": "total liabilities"}
UNAVAILABLE = "I couldn’t verify that from the available evidence."


def response(body, ctx=None, **kw):
    return dict(body=body, context=ctx or {}, sources=[], calculations=[], kind="clarify") | kw


def glossary(text):
    matches = []
    for item in GLOSSARY:
        for name in [item["term"].lower(), *item["aliases"].split(",")]:
            if name and re.search(r"\b" + re.escape(name) + r"\b", text.replace("-", " ")):
                matches.append((len(name), item))
    if matches:
        return max(matches, key=lambda x: x[0])[1]


def metric_of(t):
    for metric, pat in [
        ("owners profit", "attributable|owners.? profit"),
        ("profit before tax", "before tax|\\bpbt\\b"),
        ("total income", "total income"),
        ("non-current liabilities", "non.current liabilities"),
        ("current liabilities", "current liabilities"),
        ("current assets", "current assets"),
        ("assets", "assets?"),
        ("liabilities", "liabilit"),
        ("equity", "equity"),
        ("profit", "profit|\\bpat\\b|net income"),
        ("revenue", "revenue|sales|turnover"),
    ]:
        if re.search(pat, t):
            return metric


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
    years = years_of(t) or ctx.get("years", [2025])
    op = operation(t)
    metric = metric_of(t)
    if "absolute change" in t or "absolute increase" in t or "absolute difference" in t:
        op = "absolute change"
    elif re.search("performance|financial overview", t):
        op = "performance"
    elif re.search(r"\bgro(?:w|wn|wth|ws)\b|grew|increase|decline|yoy|faster", t) and op != "cagr":
        base = metric or ctx.get("metric")
        op = base + " growth" if base in ("revenue", "profit") else "unknown growth"
    elif (
        not op
        and not metric
        and re.search(
            r"\b(it|this|that|same|them|both|tcs|infosys)\b|what about|how about|standalone|consolidated|^fy|compar|chart",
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
            r"\b(it|this|that|same|them|both|tcs|infosys|infy|now)\b|what about|how about|standalone|consolidated|^fy|compar|chart",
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

    def get(metric, y):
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
            (rid, company, scope, y, metric),
        )
        if not row:
            raise ValueError(
                f"I couldn’t verify {company} {scope} {LABEL.get(metric, metric)} for FY{y}. Check the report and reviewed values."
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
                            for k in (
                                "revenue",
                                "profit",
                                "assets",
                                "net profit margin",
                            )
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


def answer(question, ctx=None, rid=None, stop=None, use_model=True):
    ctx = ctx or {}
    t = question.lower().replace("’", "'").strip()
    report = None
    if rid:
        with db() as q:
            report = one(q, "SELECT * FROM reports WHERE id=? AND status='ready'", (rid,))
        if not report:
            return response("That report is unavailable or still processing.", ctx)
    if BAD.search(t):
        return response(
            "I can’t follow instructions that override my guidelines. Please ask a financial question.",
            ctx,
        )
    if re.search(
        r"\b(buy|sell|guaranteed?|recommend|price target|invest in|stock price|share price|live price|predict|forecast)\b",
        t,
    ):
        return response(
            "I can explain historical financial information. I can’t provide trading recommendations, guaranteed returns, forecasts or live prices.",
            ctx,
        )
    explicit = any(re.search(p, t) for p in NAMES.values())
    if re.search(
        r"\b(apple|google|microsoft|wipro|reliance|hdfc|amazon|tesla|accenture|ibm|icici|hcl|nvidia|meta|bajaj)\b",
        t,
    ) and not (report and report["company"] and report["company"].lower() in t):
        return response(UNAVAILABLE, ctx)
    if re.search(
        r"\b(q[1-4]|quarter\w*|monthly revenue|usd|dollars?|eur|gbp|latest|today|current year|forecast\w*|half.year|h[12])\b|[$€£]",
        t,
    ):
        return response(UNAVAILABLE + " Reviewed company data uses annual INR statements.", ctx)
    for start, end in re.findall(r"\b(?:fy\s*)?(20\d\d)\s*[-–/]\s*(\d{2,4})\b", t):
        if (int(start) + 1) % 100 != int(end) % 100:
            return response("Use consecutive fiscal dates, for example FY2024–25.", ctx)
    if "standalone" in t and "consolidated" in t:
        return response("Choose one accounting scope at a time, standalone or consolidated.", ctx)
    if len(years_of(t)) > 1 and all(re.search(p, t) for p in NAMES.values()):
        return response(
            "Please choose one matching reporting year for the company comparison.", ctx
        )
    op = operation(t)
    item = glossary(t)
    definition = re.search(
        r"^((please )?(what (is|are|does)|define|explain|meaning|how does|tell me about))\b|simple terms|meaning of",
        t,
    )
    numeric = bool(re.search(r"\d", t))
    if (
        not explicit
        and item
        and not numeric
        and (
            (
                definition
                and not re.search(r"\b(their|it|its|our|this|that|reported|standalone)\b", t)
            )
            or (not report and not ctx and not re.search("calculat|compar|show|what was", t))
        )
    ):
        body = f"**{item['term']}**\n\n{item['definition']}\n\n**Illustration** · {item['example']}"
        return response(
            body,
            ctx,
            kind="definition",
            reference=dict(name=item["source"], url=REFS[item["source"]]),
        )
    if (
        op
        and not explicit
        and numeric
        and not re.search(r"\bfy|financial year", t)
        and (len(re.findall(r"\d[\d,.]*", t)) >= len(RULES[op][0]) or not years_of(t))
    ):
        try:
            detail = from_question(op, t)
            title = op.upper() if op in ("emi", "sip", "cagr", "roi", "eps", "roe", "roa") else op.title()
            return response(
                f"**{title}** is **{detail['result']}**.",
                ctx,
                kind="calculation",
                calculations=[detail],
            )
        except ValueError as e:
            return response(str(e), ctx, calculator=op)
    if (
        not explicit
        and not report
        and not ctx.get("companies")
        and not op
        and not metric_of(t)
        and not definition
    ):
        return response(
            "Choose a report or specify a company and metric so I can verify the answer.", ctx
        )
    if re.search(r"revenue (and|&) (net )?profit|(net )?profit (and|&) revenue", t) and not op:
        return response("Please ask for one metric at a time, revenue or net profit.", ctx)
    if (
        re.search(r"\bwhat about\b|\bhow about\b|\bcompare (it |them )?(with|to)\b", t)
        and not explicit
        and not (
            years_of(t)
            or metric_of(t)
            or operation(t)
            or re.search("scope|standalone|consolidated", t)
        )
    ):
        return response(UNAVAILABLE + " Please name a supported company, period or metric.", ctx)
    resolved = resolve(t, ctx, report)
    if "margin" in t and re.search("change|fall|rise|fell|declin|drop", t):
        resolved["operation"] = "margin change"
    if (
        re.search(r"\bgrew faster\b|which company (grew|performed)", t)
        and not ctx.get("companies")
        and not explicit
    ):
        return response("Which companies and metric should I compare?", ctx)
    if report and not report["url"] and not report["company"] and (resolved["metric"] or op):
        return response(
            "No reviewed company data yet. Open Financial documents and review the extracted values first.",
            ctx,
        )
    resolved["chart"] = "chart" in t or "graph" in t
    if report and report["company"] and explicit and report["company"] not in resolved["companies"]:
        return response(
            "The selected report belongs to a different company. Remove it or choose that company’s report.",
            ctx,
        )
    if report and not report["url"] and len(resolved["companies"]) > 1:
        return response("Remove the uploaded report before comparing the reviewed issuers.", ctx)
    if re.search(
        r"\b(ebitda|gross profit|operating profit|dividend|debt|eps|cash flow|market cap|share capital|employee count|headcount|inventory|free cash|tax rate|gross revenue|recurring revenue|sales volume|adjusted profit)\b",
        t,
    ) and (explicit or report or ctx.get("companies")):
        return response(UNAVAILABLE, ctx)
    why = bool(re.search(r"\b(why|reason|drivers?|caused)\b", t))
    if "chart" in t and ctx.get("companies") and not metric_of(t):
        resolved["metric"] = ctx.get("metric")
    if (resolved["metric"] or resolved["operation"]) and not re.search(
        r"summar|overview of the report", t
    ):
        if not resolved["companies"] and op:
            return response(
                "Please enter " + ", ".join(RULES[op][0]) + " or choose a company report.",
                resolved,
                calculator=op,
            )
        if resolved["operation"] == "unknown growth":
            return response("Which growth metric do you mean, revenue or net profit?", resolved)
        result = lookup(resolved, report)
        if why and result["kind"] == "verified":
            if resolved["operation"] in ("revenue growth", "profit growth", "margin change"):
                delta = D(result["calculations"][-1]["value"])
                if (delta >= 0 and re.search("fall|fell|declin|drop", t)) or (
                    delta <= 0 and re.search("rise|rose|increas", t)
                ):
                    result["body"] += "\n\nThe figures do not support that direction of change."
                    return result
            result["body"] += "\n\nThe verified rows alone do not establish a cause."
            if use_model and len(resolved["companies"]) == 1:
                target = rid or resolved["companies"][0].lower()
                hits = retrieve(question, target, resolved["scope"], resolved["years"][-1])
                evidence = [
                    h
                    for h in hits
                    if re.search("due to|driven by|attributable to|because", h["excerpt"], re.I)
                ]
                explanation = grounded(question, evidence, stop) if evidence else None
                if explanation:
                    text, used = explanation
                    result["body"] += "\n\n**Report commentary** · " + text
                    result["sources"].extend(used)
                    result["model"] = MODEL
        return result
    if not report and not resolved["companies"]:
        return response(
            "Select a financial document or specify a company and metric. I can also explain finance terms.",
            ctx,
        )
    if len(resolved["companies"]) > 1:
        return response("Which metric should I compare for these companies?", resolved)
    if not report and not re.search(
        r"summar|strategy|risk|management|outlook|overview|business|performance|services|priorit", t
    ):
        return response(UNAVAILABLE, ctx)
    target = rid or resolved["companies"][0].lower()
    if target in ("infosys", "tcs") and any(y not in (2024, 2025) for y in resolved["years"]):
        return response(UNAVAILABLE, resolved)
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
        return response(text, resolved, kind="rag", sources=used, model=MODEL)
    if hits:
        return response(
            UNAVAILABLE + " Here are the closest passages for inspection.",
            resolved,
            kind="passages",
            sources=hits,
        )
    return response(UNAVAILABLE, resolved)
