"""All operands are Decimal strings. Monetary arguments use a single display scale."""

import re
from decimal import ROUND_HALF_UP, DecimalException, localcontext
from decimal import Decimal as D

SCALES = {
    "rupees": 1,
    "lakh": 100000,
    "million": 1000000,
    "crore": 10000000,
    "billion": 1000000000,
}
# Name, ordered operands, formula, output unit, implementation
RULES = {}


def rule(name, fields, formula, unit, fn):
    RULES[name] = (fields.split(), formula, unit, fn)


def dec(value):
    # A prior calculation may carry 80 significant digits. Preserve them until display.
    if isinstance(value, D) and value.is_finite():
        return value
    s = str(value).strip().replace("₹", "").strip()
    if "," in s and not re.fullmatch(
        r"(?:-|\()?(?:\d{1,2}(?:,\d\d)*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d+)?\)?", s
    ):
        raise ValueError("Check the comma grouping of the amount.")
    s = s.replace(",", "")
    if s.startswith("(") and s.endswith(")"):
        s = "-" + s[1:-1]
    if not re.fullmatch(r"-?\d{1,30}(?:\.\d{1,16})?", s):
        raise ValueError("Enter a valid decimal amount for every input.")
    return D(s)


def indian(x, places=None):
    x = D(x)
    if places is None and x.as_tuple().exponent < -10:
        places = 10
    if places is not None:
        x = x.quantize(D(1).scaleb(-places), rounding=ROUND_HALF_UP)
    n, _, f = format(abs(x), "f").partition(".")
    tail, n = n[-3:], n[:-3]
    while n:
        tail, n = n[-2:] + "," + tail, n[:-2]
    return ("-" if x < 0 else "") + tail + ("." + f if f else "")


def growth(previous, current):
    if previous <= 0:
        raise ValueError(
            f"Growth requires a positive base. Absolute change = {indian(current - previous)}."
        )
    return (current - previous) * 100 / previous


def emi(principal, rate, months):
    r = rate / 1200
    return principal * r / (1 - (1 + r) ** (-months)) if r else principal / months


def sip(payment, rate, months):
    r = rate / 1200
    return payment * ((1 + r) ** months - 1) * (1 + r) / r if r else payment * months


for name in ["revenue growth", "profit growth"]:
    rule(name, "previous current", "(current − previous) × 100 ÷ previous", "%", growth)
for name, numerator, denominator in [
    ("net profit margin", "profit", "revenue"),
    ("gross profit margin", "gross_profit", "revenue"),
    ("operating profit margin", "operating_profit", "revenue"),
    ("roe", "profit", "average_equity"),
    ("roa", "profit", "average_assets"),
]:
    rule(
        name,
        f"{numerator} {denominator}",
        f"{numerator} × 100 ÷ {denominator}",
        "%",
        lambda a, b: a * 100 / b,
    )
for name, numerator, denominator, unit in [
    ("debt to equity", "debt", "equity", "×"),
    ("current ratio", "current_assets", "current_liabilities", "×"),
    ("eps", "common_earnings", "weighted_shares", "INR/share"),
]:
    rule(
        name, f"{numerator} {denominator}", f"{numerator} ÷ {denominator}", unit, lambda a, b: a / b
    )
rule(
    "quick ratio",
    "current_assets inventory current_liabilities",
    "(current_assets − inventory) ÷ current_liabilities",
    "×",
    lambda a, b, c: (a - b) / c,
)
rule(
    "cagr",
    "initial final years",
    "((final ÷ initial) ^ (1 ÷ years) − 1) × 100",
    "%",
    lambda a, b, t: ((b / a) ** (D(1) / t) - 1) * 100,
)
rule("roi", "cost proceeds", "(proceeds − cost) × 100 ÷ cost", "%", growth)
rule(
    "simple interest",
    "principal rate years",
    "principal × rate × years ÷ 100",
    "money",
    lambda p, r, t: p * r * t / 100,
)
rule(
    "compound interest",
    "principal rate years",
    "principal × ((1 + rate ÷ 100) ^ years − 1)",
    "money",
    lambda p, r, t: p * ((1 + r / 100) ** t - 1),
)
rule("emi", "principal rate months", "principal × r ÷ (1 − (1 + r) ^ (−months))", "money", emi)
rule("sip", "payment rate months", "payment × ((1 + r) ^ months − 1) × (1 + r) ÷ r", "money", sip)
rule("absolute change", "previous current", "current − previous", "money", lambda a, b: b - a)
rule("margin change", "previous current", "current − previous", "pp", lambda a, b: b - a)


def calculate(name, inputs, scale="rupees", periods=None, currency="INR", scopes=None, units=None):
    if name not in RULES or scale not in SCALES or currency != "INR":
        raise ValueError("Use a supported formula and a single INR scale.")
    fields, formula, unit, fn = RULES[name]
    if set(inputs) != set(fields):
        raise ValueError("Required inputs are " + ", ".join(fields))
    if scopes and (len(set(scopes)) > 1 or not set(scopes) <= {"consolidated", "standalone"}):
        raise ValueError("Use a single accounting scope.")
    if periods:
        if "previous" in fields:
            if len(periods) != 2 or periods[1] != periods[0] + 1:
                raise ValueError("Use consecutive financial years.")
        elif len(set(periods)) > 1:
            raise ValueError("Use matching financial periods.")
    values = {k: dec(inputs[k]) for k in fields}
    if units:
        for k, input_unit in units.items():
            if (
                k not in values
                or input_unit not in SCALES
                or k in ("months", "years", "weighted_shares", "rate")
            ):
                raise ValueError("Use compatible INR units for monetary inputs only.")
            values[k] = values[k] * SCALES[input_unit] / SCALES[scale]
    for k, v in values.items():
        if k in ("months", "years") and (v <= 0 or v > 1200 or (k == "months" and v != int(v))):
            raise ValueError("Use a positive term of at most 1,200 periods and whole months.")
        if (
            k in ("rate", "payment", "principal", "final", "inventory")
            and v < 0
            or k == "rate"
            and v > 1000
        ):
            raise ValueError("Use non-negative inputs and annual rates up to 1,000%.")
        if (
            k
            in (
                "initial",
                "weighted_shares",
                "revenue",
                "average_assets",
                "average_equity",
                "equity",
                "current_liabilities",
            )
            and v <= 0
        ):
            raise ValueError(f"{k} must be positive. Division by zero is undefined.")
    with localcontext() as c:
        c.prec = 80
        try:
            value = fn(*values.values())
            if name == "eps":
                value *= SCALES[scale]
                formula += f" × {SCALES[scale]}"
            if abs(value) >= D("1e60"):
                raise ValueError("Result exceeds supported range.")
            subs = formula
            steps = []
            for k, v in values.items():
                subs = re.sub(r"\b" + k + r"\b", indian(v), subs)
            if "months" in fields:
                rate = values["rate"] / 1200
                steps.append("Monthly r = annual rate ÷ 1,200 = " + indian(rate, 8))
                subs = re.sub(r"\br\b", "(" + indian(rate, 8) + ")", subs)
                if not rate:
                    subs = f"{indian(next(iter(values.values())))} {'÷' if name == 'emi' else '×'} {values['months']} (zero interest)"
            if name == "emi":
                principal_inr = values["principal"] * SCALES[scale]
                total_payment = (
                    (value * SCALES[scale] if unit == "money" and scale != "rupees" else value)
                    * values["months"]
                )
                total_interest = total_payment - principal_inr
                steps.append(
                    f"Total payment = {indian(total_payment, 2)} INR · Total interest paid = {indian(total_interest, 2)} INR"
                )
            if "growth" in name:
                steps.append(
                    "Absolute change = "
                    + indian(values["current"] - values["previous"])
                    + " "
                    + scale
                )
            if unit == "money" and name != "absolute change" and scale != "rupees":
                value *= SCALES[scale]
                formula = f"({formula}) × {SCALES[scale]}"
                subs = f"({subs}) × {indian(SCALES[scale])}"
                unit = "INR"
            elif unit == "money":
                unit = "INR" if scale == "rupees" else "INR " + scale
            result = indian(value, 2)
            display = result + ("" if unit in ("%", "×") else " ") + unit
            return dict(
                name=name,
                formula=formula,
                inputs={k: indian(v) for k, v in values.items()},
                scale="percent" if name == "margin change" else scale,
                substitution=subs,
                steps=steps + [subs + " = " + display],
                result=display,
                unit=unit,
                value=str(value),
            )
        except DecimalException as e:
            raise ValueError("Calculation undefined for these inputs.") from e


ALIASES = {
    "return on equity": "roe",
    "return on assets": "roa",
    "earnings per share": "eps",
    "return on investment": "roi",
    "compound annual growth rate": "cagr",
    "debt to equity ratio": "debt to equity",
    "net margin": "net profit margin",
    "profit margin": "net profit margin",
    "monthly instalment": "emi",
    "systematic investment plan": "sip",
}


def operation(text):
    text = text.lower().replace("-", " ")
    for k in sorted([*ALIASES, *RULES], key=len, reverse=True):
        if re.search(r"\b" + k + r"\b", text):
            return ALIASES.get(k, k)


def from_question(name, text):
    if re.search(r"[$€£]|\b(usd|eur|gbp|dollars?)\b", text, re.I):
        raise ValueError("Please supply all amounts in INR. I cannot verify a currency conversion.")
    fields = RULES[name][0]
    cleaned = re.sub(r"\bfy\s*'?\d{2,4}(?:\s*-\s*\d{2,4})?\b", "", text.lower())
    matches = list(
        re.finditer(
            r"(?<![\w.])-?\d[\d,]*(?:\.\d+)?(?:\s*(crores?|lakhs?|rupees?|years?|months?|%))?",
            cleaned,
        )
    )
    if len(matches) != len(fields):
        raise ValueError(
            "Please provide " + ", ".join(fields) + " in that order. Annual rates use percent."
        )
    units = [(m[1] or "").rstrip("s") for m in matches]
    scale = next((u for u in units if u in ("lakh", "crore")), "rupees")
    amounts = {}
    remaining = fields.copy()
    labels = []
    for u in units:
        label = None
        if u == "%" and "rate" in fields:
            label = "rate"
        if u in ("year", "month"):
            label = next((k for k in fields if k in ("years", "months")), None)
            if not label:
                raise ValueError("Please separate periods from monetary amounts.")
        if label:
            if label not in remaining:
                raise ValueError("Specify one annual rate and one term.")
            remaining.remove(label)
        labels.append(label)
    for label, m, u in zip(labels, matches, units, strict=False):
        field = label or remaining.pop(0)
        v = dec(re.match(r"-?[\d,.]+", m[0])[0].rstrip(".,"))
        if u in ("crore", "lakh", "rupee"):
            if field in ("years", "months", "rate", "weighted_shares"):
                raise ValueError("Check the amount, rate and time units.")
            v = v * SCALES["rupees" if u == "rupee" else u] / SCALES[scale]
        elif u == "%" and field != "rate" and name != "margin change":
            raise ValueError("Use amounts for this formula, not percentages.")
        if field == "months" and u == "year":
            v *= 12
        if field == "years" and u == "month":
            v /= 12
        amounts[field] = v
    if (
        name.endswith("margin")
        and re.search(r"revenue|sales", text, re.I)
        and re.search(r"revenue|sales", text, re.I).start() < text.lower().rfind("profit")
    ):
        amounts = dict(zip(fields, reversed(list(amounts.values())), strict=False))
    return calculate(name, amounts, scale)
