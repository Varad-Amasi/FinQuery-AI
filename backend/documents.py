import hashlib
import json
import logging
import re
import threading
from collections import Counter

import pandas as pd
import pdfplumber
import pypdfium2 as pdfium

from .db import HOME, ROOT, db, one
from .finance import dec, indian
from .retrieval import embed_missing, split

FILINGS = json.loads((ROOT / "data/filings.json").read_text())
METRICS = {
    "revenue": "revenue from operations",
    "total income": "total income",
    "profit": "profit after tax",
    "owners profit": "profit attributable to owners",
    "profit before tax": "profit before tax",
    "assets": "total assets",
    "equity": "total equity",
    "current assets": "total current assets",
    "current liabilities": "total current liabilities",
    "non-current liabilities": "total non-current liabilities",
    "liabilities": "total liabilities",
    "eps": "basic earnings per share",
}
worker = threading.Lock()

SCALE_PATTERNS = [
    ("crore", r"\bin\s+(?:₹|rs\.?|inr|c|h)?\s*crores?\b|\((?:₹|rs\.?|inr|c|h)?\s*in\s*crores?|\b(?:₹|rs\.?|inr)\s*crores?\b"),
    ("million", r"\bin\s+(?:₹|rs\.?|inr|c|h)?\s*millions?\b|\((?:₹|rs\.?|inr|c|h)?\s*in\s*millions?|\b(?:₹|rs\.?|inr)\s*millions?\b"),
    ("billion", r"\bin\s+(?:₹|rs\.?|inr|c|h)?\s*billions?\b|\((?:₹|rs\.?|inr|c|h)?\s*in\s*billions?|\b(?:₹|rs\.?|inr)\s*billions?\b"),
    ("lakh", r"\bin\s+(?:₹|rs\.?|inr|c|h)?\s*lakhs?\b|\((?:₹|rs\.?|inr|c|h)?\s*in\s*lakhs?|\b(?:₹|rs\.?|inr)\s*lakhs?\b"),
]

_GENERIC_NAME_WORDS = {
    "integrated", "annual", "report", "reports", "consolidated", "standalone",
    "financial", "statements", "statement", "contents", "about", "the", "our",
    "reporting", "context", "corporate", "overview", "performance", "outlook",
    "sustainability", "value", "creation", "stakeholders", "risk", "management",
    "statutory", "board", "notice", "auditor", "auditors", "independent",
    "subsidiary", "subsidiaries", "company", "group", "business", "services",
    "limited", "ltd", "inc", "corp", "plc", "india", "indian", "fiscal", "year",
    "summary", "highlights", "notes", "balance", "sheet", "income", "profit",
    "loss", "cash", "flow", "equity", "liabilities", "assets", "global", "new",
    "digital", "technology", "technologies", "solutions", "holdings", "group",
}


def detect_scale(body: str) -> str:
    head = body[:1100].lower()
    for scale, pat in SCALE_PATTERNS:
        if re.search(pat, head):
            return scale
    low = body.lower()
    for scale, pat in SCALE_PATTERNS:
        if re.search(pat, low):
            return scale
    return "rupees"


def detect_scope(body: str, section: str = "") -> str | None:
    head = (section + "\n" + body[:650]).lower()
    has_cons = "consolidated" in head
    has_sa = "standalone" in head
    if has_cons and not has_sa:
        return "consolidated"
    if has_sa and not has_cons:
        return "standalone"
    low = body.lower()
    has_cons = "consolidated" in low
    has_sa = "standalone" in low
    if has_cons and not has_sa:
        return "consolidated"
    if has_sa and not has_cons:
        return "standalone"
    return None


def detect_years(body: str) -> list[int]:
    head = body[:900]
    found = []
    # Prefer column header dates like "March 31, 2025" or "31 March 2025" or "FY2025".
    for m in re.finditer(
        r"\b(?:march|mar|december|dec|june|jun|september|sep)\s+\d{1,2},?\s+(20\d{2})\b|\b\d{1,2}\s+(?:march|mar|december|dec)\s+(20\d{2})\b|\bfy\s*['’]?(20\d{2})\b",
        head,
        re.I,
    ):
        y = int(next(g for g in m.groups() if g))
        if y not in found:
            found.append(y)
    if not found:
        for v in re.findall(r"\b(20\d{2})\b", head):
            y = int(v)
            if y not in found:
                found.append(y)
    # Sort descending when matching typical right-to-left annual statements (FY25, FY24).
    if len(found) >= 2:
        return found[:2]
    return found or [None]


def detect_company(pages: list[tuple[str, list]], metadata: dict | None = None, filename: str = "") -> str | None:
    candidates: Counter[str] = Counter()

    def add_name(raw: str, weight: int):
        cleaned = " ".join(raw.split()).strip(" .,-|:")
        tokens = [t.lower().strip(".") for t in cleaned.split()]
        if not tokens or all(t in _GENERIC_NAME_WORDS for t in tokens):
            return
        while len(tokens) > 1 and (
            tokens[-1] in _GENERIC_NAME_WORDS
            or tokens[-1] in ("our", "the", "and", "of", "at", "in", "for", "on", "to")
        ):
            cleaned = cleaned.rsplit(" ", 1)[0]
            tokens.pop()
        if len(tokens) > 1 and cleaned.split()[0].lower() in _GENERIC_NAME_WORDS:
            return
        # Reject single ordinary lowercase-like words or stopwords.
        if 3 <= len(cleaned) <= 40:
            candidates[cleaned] += weight

    early_text = "\n".join(b[:1600] for b, _ in pages[:25])
    wide_text = "\n".join(b for b, _ in pages[:120])

    # Strongest legal/filing signals across the report.
    for pat, text, weight in [
        (r"(?:[Tt]o the [Mm]embers of|for and on behalf of(?:\s+the\s+Board\s+of\s+Directors\s+of)?)\s+([A-Z][A-Za-z0-9&]{2,24}(?:\s+[A-Z][A-Za-z0-9&]{2,20}){0,2})\s+(?:Limited|Ltd\.?|Inc\.?|PLC)", wide_text, 10),
        (r"\b([A-Z][A-Za-z0-9&]{2,24}(?:\s+[A-Z][A-Za-z0-9&]{2,20}){0,2})\s+(?:Integrated\s+)?Annual\s+Report\b", early_text, 6),
        (r"\b(?:About|ABOUT)\s+([A-Z][A-Za-z0-9&]{2,24}(?:\s+[A-Z][A-Za-z0-9&]{2,20})?)\b", early_text, 5),
        (r"\b(?:Sustainability|SUSTAINABILITY)\s+(?:at|AT)\s+([A-Z][A-Za-z0-9&]{2,24})\b", early_text, 4),
        (r"©\s*20\d{2}\s+([A-Z][A-Za-z0-9&]{2,24}(?:\s+[A-Z][A-Za-z0-9&]{2,20})?)", wide_text, 5),
        (r"\b([A-Z][A-Za-z0-9&]{2,24})\s+(?:Limited|Ltd\.?|Inc\.?|PLC)\b", wide_text, 3),
    ]:
        for m in re.finditer(pat, text):
            add_name(m.group(1), weight)

    # First-page pipe title pattern like "Orchard Foods | Synthetic classroom example"
    if pages:
        m = re.match(r"^([A-Z][A-Za-z0-9&]{2,24}(?:\s+[A-Z][A-Za-z0-9&]{2,20}){0,2})\s*\|", pages[0][0].strip())
        if m:
            add_name(m.group(1), 12)

    if metadata:
        for key in ("Title", "Author"):
            val = str(metadata.get(key) or "")
            m = re.match(r"^([A-Z][A-Za-z0-9&]{2,24})\b", val.strip())
            if m and m.group(1).lower() not in _GENERIC_NAME_WORDS:
                add_name(m.group(1), 3)

    if filename:
        stem = re.sub(r"\.pdf$", "", filename, flags=re.I)
        parts = [p for p in re.split(r"[\s_\-]+", stem) if p]
        if parts and re.fullmatch(r"[A-Za-z]{3,20}", parts[0]) and parts[0].lower() not in _GENERIC_NAME_WORDS:
            add_name(parts[0].title(), 4)

    if not candidates:
        return None
    best = candidates.most_common(1)[0][0]
    if best.isupper() and len(best) > 4:
        best = best.title()
    return best


def is_primary_statement(body: str) -> str | None:
    head = body[:700].lower()
    if "notes to the" in head or "notes forming part" in head:
        return None
    if "statements of changes in equity" in head or "statement of changes in equity" in head:
        return None
    if "cash flow" in head or "cash flows" in head:
        return None
    if "balance sheet" in head and ("total assets" in body.lower() or "total liabilities" in body.lower() or "total current assets" in body.lower()):
        return "balance sheet"
    if (
        re.search(r"statements?\s+of\s+profit\s+and\s+loss|income\s+statement|annual\s+results", head)
        and re.search(r"revenue\s+from\s+operations|net\s+sales|total\s+revenue|profit\s+for\s+the\s+year|profit\s+after\s+tax", body.lower())
    ):
        return "income statement"
    return None


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def bbox(page, word):
    return [
        round(word[k] / (page.width if k.startswith("x") else page.height), 6)
        for k in ("x0", "top", "x1", "bottom")
    ]


def page_data(page, tables):
    body = page.extract_text(x_tolerance=2, y_tolerance=3) or ""
    body = "\n".join(" ".join(line.split()) for line in body.splitlines() if line.strip())
    extracted = []
    if tables:
        for table in page.find_tables()[:25]:
            grid = table.extract()
            if len(grid) < 2:
                continue
            matrix = [[" ".join((cell or "").split()) for cell in row] for row in grid]
            extracted.append({"box": table.bbox, "rows": matrix})
    return body, extracted


def save_page(q, rid, n, label, section, body, tables, passages):
    q("INSERT INTO pages VALUES(?,?,?,?,?,?)", (rid, n, label, section, body, json.dumps(tables)))
    parts = []
    for passage in passages:
        for chunk in split(passage):
            parts.append((rid, n, chunk))
    if parts:
        q("INSERT INTO chunks(report,page,body) VALUES(?,?,?)", parts)


def fact(q, rid, n, company, year, scope, metric, raw, scale, section, line, box, verified=False):
    q(
        """INSERT INTO facts(report,page,company,year,scope,metric,value,original,unit,currency,
    section,excerpt,box,status,reviewed,reviewer) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,CASE WHEN ? THEN CURRENT_TIMESTAMP END,?)""",
        (
            rid,
            n,
            company,
            year,
            scope,
            metric,
            str(dec(raw)),
            raw,
            scale,
            "INR",
            section,
            line,
            json.dumps(box),
            "verified" if verified else "pending",
            verified,
            "Reviewed CSV" if verified else None,
        ),
    )


_STATEMENT_ROWS = [
    ("revenue", r"^revenue\s+from\s+operations\b|^net\s+sales\b|^total\s+revenue\b"),
    ("total income", r"^total\s+income\b"),
    ("profit before tax", r"^profit\s+before\s+tax\b"),
    ("profit", r"^profit\s+for\s+the\s+year\b|^net\s+profit\s+for\s+the\s+year\b|^profit\s+after\s+tax\b|^net\s+profit\b"),
    ("current assets", r"^total\s+current\s+assets\b"),
    ("assets", r"^total\s+assets\b"),
    ("non-current liabilities", r"^total\s+non[- ]current\s+liabilities\b"),
    ("current liabilities", r"^total\s+current\s+liabilities\b"),
    ("liabilities", r"^total\s+liabilities\b"),
    ("equity", r"^total\s+equity\b(?!\s+and\s+liabilities)"),
]

_EXCLUDED_LINE = re.compile(
    r"%|\b(increased by|decreased by|declined by|recognized from|recognised from|contract liabilities|before share of|exceptional|continuing|discontinu|share capital|equity and liabilities)\b",
    re.I,
)


def _extract_trailing_values(line: str, max_count: int) -> list[str]:
    """Pull up to max_count right-aligned financial amounts, ignoring leading Note numbers."""
    # Remove trailing footnote markers like (1) or *
    cleaned = re.sub(r"\s*\*$", "", line.strip())
    tokens = re.findall(r"\(?-?\d[\d,]*(?:\.\d+)?\)?", cleaned)
    if not tokens:
        return []
    # Drop a standalone small note reference token (e.g. "22" in "Revenue from operations 22 890,884 897,603")
    if len(tokens) > max_count and re.fullmatch(r"\d{1,2}", tokens[0]):
        tokens = tokens[1:]
    return tokens[-max_count:] if max_count else tokens


def candidates(q, rid, n, body, company, section):
    years = detect_years(body)
    scope = detect_scope(body, section)
    scale = detect_scale(body)
    stmt = is_primary_statement(body)
    eff_section = section
    if stmt and scope:
        eff_section = f"{scope.title()} {stmt}"
    elif stmt:
        eff_section = stmt.title()

    in_eps_block = False
    in_profit_attr_block = False

    for line in body.splitlines():
        stripped = line.strip()
        low = stripped.lower()
        if not stripped:
            continue

        if re.search(r"earnings?\s+per\s+(?:equity\s+)?share", low):
            in_eps_block = True
            in_profit_attr_block = False
            continue
        if re.search(r"weighted\s+average\s+number\s+of", low):
            in_eps_block = False
            continue
        if re.search(r"^profit\s+for\s+the\s+year\s+attributable\s+to", low):
            in_profit_attr_block = True
            continue
        if re.search(r"^(?:other\s+comprehensive\s+income|total\s+comprehensive\s+income)", low):
            in_profit_attr_block = False

        if in_eps_block and re.match(r"^basic\b", low) and "%" not in stripped:
            vals = _extract_trailing_values(stripped, len(years))
            if vals:
                for year, v in zip(years, vals, strict=False):
                    try:
                        fact(q, rid, n, company, year, scope, "eps", v, "rupees", eff_section, stripped, None)
                    except ValueError:
                        pass
                in_eps_block = False
                continue

        if in_profit_attr_block and re.search(r"^(?:equity\s+holders|owners|shareholders)\s+of\s+the\s+company", low):
            vals = _extract_trailing_values(stripped, len(years))
            if vals:
                for year, v in zip(years, vals, strict=False):
                    try:
                        fact(q, rid, n, company, year, scope, "owners profit", v, scale, eff_section, stripped, None)
                    except ValueError:
                        pass
                in_profit_attr_block = False
                continue

        if _EXCLUDED_LINE.search(stripped):
            continue

        # Only extract clean tabular statement lines (ignore prose sentences).
        if not stmt and len(stripped) > 95:
            continue

        matched_metric = None
        for metric, pat in _STATEMENT_ROWS:
            if re.search(pat, low):
                matched_metric = metric
                break
        if not matched_metric:
            continue

        vals = _extract_trailing_values(stripped, len(years))
        if not vals:
            continue
        # Require sensible column alignment for annual statements.
        if stmt and len(years) == 2 and len(vals) == 1:
            continue
        for year, v in zip(years, vals, strict=False):
            try:
                fact(q, rid, n, company, year, scope, matched_metric, v, scale, eff_section, stripped, None)
            except ValueError:
                pass


def reextract_report(rid):
    """Refresh auto-detected company and pending statement facts without re-embedding chunks."""
    with db() as q:
        info = one(q, "SELECT * FROM reports WHERE id=?", (rid,))
        if not info or info["url"]:
            return None
        page_rows = list(
            q("SELECT page, section, body FROM pages WHERE report=? ORDER BY page", (rid,)).mappings()
        )
        pages = [(r["body"], []) for r in page_rows]
        meta = json.loads(info["metadata"] or "{}")
        company = info["company"] or detect_company(pages, meta, info["name"])
        if company and not info["company"]:
            q("UPDATE reports SET company=? WHERE id=?", (company, rid))
        # Preserve manually reviewed rows; refresh only pending extracted rows.
        q("DELETE FROM facts WHERE report=? AND status='pending'", (rid,))
        for r in page_rows:
            candidates(q, rid, r["page"], r["body"], company, r["section"])
        return company


def ingest(rid):
    path = HOME / f"{rid}.pdf"
    try:
        with worker, pdfplumber.open(path) as pdf:
            if pdf.doc.encryption:
                raise ValueError("Encrypted PDFs are unsupported. Export an unlocked copy.")
            count = len(pdf.pages)
            if count > 1000:
                raise ValueError("Use a document of up to 1,000 pages.")
            pages = []
            with db() as q:
                info = one(q, "SELECT * FROM reports WHERE id=?", (rid,))
                q(
                    "UPDATE reports SET pages=?,metadata=? WHERE id=?",
                    (count, json.dumps(pdf.metadata, default=str), rid),
                )
            for n, p in enumerate(pdf.pages, 1):
                pages.append(page_data(p, True))
                p.close()
                if n % 5 == 0 or n == count:
                    with db() as q:
                        q("UPDATE reports SET progress=? WHERE id=?", (int(75 * n / count), rid))
            if sum(len(re.findall(r"\w", b)) for b, _ in pages) < 12:
                raise ValueError("No readable text found. Scanned PDFs need OCR before upload.")
            edges = Counter(
                line for b, _ in pages for line in (b.splitlines()[:1] + b.splitlines()[-1:])
            )
            detected = info["company"] or detect_company(pages, pdf.metadata or {}, info["name"])
            with db() as q:
                if detected and not info["company"]:
                    q("UPDATE reports SET company=? WHERE id=?", (detected, rid))
                for n, (body, tables) in enumerate(pages, 1):
                    lines = [
                        l
                        for l in body.splitlines()
                        if edges[l] < max(3, count * 0.7) or re.search(r"crore|INR|lakh|million|billion|₹", l, re.I)
                    ]
                    section = next(iter(lines), "Page " + str(n))[:100]
                    passages = ["\n".join(lines)]
                    for t in tables:
                        header, *matrix = t["rows"]
                        passages.extend(
                            section
                            + " | "
                            + " | ".join(f"{a}: {b}" for a, b in zip(header, row, strict=False))
                            for row in matrix
                        )
                    save_page(q, rid, n, str(n), section, body, tables, passages)
                    candidates(q, rid, n, body, detected, section)
                q("UPDATE reports SET progress=85 WHERE id=?", (rid,))
            embed_missing(rid)
            with db() as q:
                q("UPDATE reports SET status='ready',progress=100 WHERE id=?", (rid,))
    except Exception as exc:
        logging.warning("PDF import failed (%s)", type(exc).__name__)
        reason = (
            str(exc)
            if isinstance(exc, ValueError)
            else "Could not read or index this PDF. Check encryption and file integrity."
        )
        with db() as q:
            q("UPDATE reports SET status='error',error=? WHERE id=?", (reason[:250], rid))


def import_filing(company, path):
    meta = FILINGS[company]
    if digest(path) != meta["sha256"]:
        raise ValueError(f"{company} filing checksum changed. Review before importing.")
    rid = company.lower()
    reviewed = pd.read_csv(ROOT / "data/reviewed.csv")
    reviewed = reviewed[reviewed.company == company]
    with pdfplumber.open(path) as pdf, pdfium.PdfDocument(path) as text_pdf, db() as q:
        if one(q, "SELECT id FROM reports WHERE id=?", (rid,)):
            return
        q(
            """INSERT INTO reports(id,name,company,checksum,url,status,progress,pages,metadata)
           VALUES(?,?,?,?,?,'ready',100,?,?)""",
            (
                rid,
                company + " Integrated Annual Report 2024–25",
                company,
                meta["sha256"],
                meta["url"],
                len(pdf.pages),
                json.dumps(meta),
            ),
        )
        for n in range(1, len(text_pdf) + 1):
            records = reviewed[reviewed.page == n]
            if records.empty:
                page = text_pdf[n - 1]
                body = page.get_textpage().get_text_bounded().replace("\r", "").strip()
                section = body.split("\n")[0][:100] or "Report"
                label = text_pdf.get_page_label(n - 1) or ""
                save_page(
                    q, rid, n, label, section, body, [], [company + " " + body] if body else []
                )
                page.close()
                continue
            else:
                page = pdf.pages[n - 1]
                body, tables = page_data(page, False)
                label = str(records.iloc[0].printed)
                section = (
                    "Board’s report"
                    if n == 31
                    else records.iloc[0].scope.title()
                    + (" income statement" if n in (182, 254) else " balance sheet")
                )
            save_page(
                q, rid, int(n), label, section, body, tables, [company + " " + section + " " + body]
            )
            words = page.extract_words(x_tolerance=2)
            for _, r in records.iterrows():
                for year in (2025, 2024):
                    value = str(r[str(year)])
                    matches = [w for w in words if w["text"].replace(",", "") == value]
                    if not matches:
                        raise ValueError(f"Missing {company} page {n} cell {value}")
                    expected = METRICS[r.metric]
                    if company == "TCS":
                        expected = {
                            "owners profit": "shareholders of the company",
                            "profit": "profit for the year",
                        }.get(r.metric, expected)
                    for w in matches:
                        line = " ".join(
                            k["text"]
                            for k in sorted(words, key=lambda z: z["x0"])
                            if abs(k["top"] - w["top"]) < 3
                        )
                        if line.lower().startswith(expected):
                            break
                    else:
                        raise ValueError(f"Wrong row {company} {n}: {expected} ({value})")
                    fact(
                        q,
                        rid,
                        int(n),
                        company,
                        year,
                        r.scope,
                        r.metric,
                        w["text"],
                        "crore",
                        section,
                        line,
                        bbox(page, w),
                        True,
                    )
                    desc = f"{company} {r.scope} FY{year} {METRICS[r.metric]} INR {indian(int(value))} crore"
                    q("INSERT INTO chunks(report,page,body) VALUES(?,?,?)", (rid, int(n), desc))
            page.close()
