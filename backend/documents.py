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
}
worker = threading.Lock()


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


def candidates(q, rid, n, body, company, section):
    years = list(dict.fromkeys(int(v) for v in re.findall(r"\b20[0-9]{2}\b", body[:900])))
    years = years[:2] or [None]
    scope = next((s for s in ("standalone", "consolidated") if s in body.lower()), None)
    scale = next((s for s in ("crore", "lakh") if s in body.lower()), "rupees")
    for line in body.splitlines():
        for metric, label in sorted(METRICS.items(), key=lambda x: -len(x[1])):
            if line.lower().startswith(
                (label, metric, "net profit" if metric == "profit" else label)
            ):
                values = re.findall(r"\(?-?\d[\d,]*(?:\.\d+)?\)?", line)
                for year, v in zip(years, values[-len(years) :], strict=False):
                    try:
                        fact(q, rid, n, company, year, scope, metric, v, scale, section, line, None)
                    except ValueError:
                        pass
                break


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
            with db() as q:
                for n, (body, tables) in enumerate(pages, 1):
                    lines = [
                        l
                        for l in body.splitlines()
                        if edges[l] < max(3, count * 0.7) or re.search(r"crore|INR|lakh|₹", l, re.I)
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
                    candidates(q, rid, n, body, info["company"], section)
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
