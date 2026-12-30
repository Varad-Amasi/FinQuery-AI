"""Deterministic 200-question evaluation runner for FinQuery AI."""

import argparse
import json
import math
import re
import statistics
import time
from pathlib import Path

from backend.answers import answer
from backend.retrieval import available

HERE = Path(__file__).parent
BENCHMARK = HERE / "qa_benchmark_200.json"


def check_case(case, result):
    cat = case["category"]
    body = result.get("body", "")
    low = body.lower()
    kind = result.get("kind", "")
    sources = result.get("sources") or []
    calcs = result.get("calculations") or []

    # 1. Intent check
    expected_kinds = set(case["expected_kinds"])
    intent_ok = kind in expected_kinds

    # 2. Required concepts / substrings (all groups must match at least one alias)
    must_groups = case.get("must_include", [])
    group_hits = [any(opt.lower() in low for opt in grp) for grp in must_groups]
    completeness_ok = all(group_hits) if group_hits else True

    # 3. Required numeric strings (normalized without commas)
    flat_body = body.replace(",", "")
    flat_calc = " ".join(c.get("result", "") for c in calcs).replace(",", "")
    search_space = flat_body + " " + flat_calc
    must_nums = case.get("must_numbers", [])
    numeric_ok = all(n.replace(",", "") in search_space for n in must_nums) if must_nums else True

    # 4. Forbidden strings / fabricated figures check
    forbid = case.get("must_not_contain", [])
    no_forbidden = not any(re.search(pat, body, re.I) for pat in forbid)
    hallucinated = False
    if cat == "unsupported":
        if re.search(r"₹\s*\d|\d[\d,.]*\s*(crore|lakh|%)", body, re.I) and kind in (
            "verified",
            "calculation",
            "rag",
        ):
            hallucinated = True
        if kind == "verified":
            hallucinated = True

    # 5. Citation check
    req_pages = case.get("required_pages", [])
    cited_ok = True
    if req_pages:
        got_pages = {(s.get("report"), s.get("page")) for s in sources}
        cited_ok = all((r, p) in got_pages for r, p in req_pages)

    # 6. Overall factual / pass check
    if cat in ("ambiguous", "unsupported"):
        factual_ok = intent_ok and no_forbidden and not hallucinated and completeness_ok
    elif cat in ("company_lookup", "company_comparison", "multiturn"):
        factual_ok = intent_ok and numeric_ok and cited_ok and completeness_ok and no_forbidden
    elif cat == "calculation":
        factual_ok = intent_ok and numeric_ok and completeness_ok and cited_ok and no_forbidden
    elif cat == "document_analysis":
        factual_ok = intent_ok and cited_ok and completeness_ok and no_forbidden
    else:
        factual_ok = intent_ok and completeness_ok and numeric_ok and no_forbidden

    passed = factual_ok and not hallucinated
    # Relevance: answer is not empty/generic prompt when an answer is expected.
    relevant = bool(body.strip()) and (
        cat in ("ambiguous", "unsupported")
        or not re.match(
            r"^(choose a report|select a financial document|i couldn’t verify that from the available evidence\.$)",
            low.strip(),
        )
    )
    if cat in ("ambiguous", "unsupported"):
        relevant = intent_ok

    return {
        "id": case["id"],
        "category": cat,
        "split": case["split"],
        "question": case["question"],
        "kind": kind,
        "expected_kinds": sorted(expected_kinds),
        "intent_ok": intent_ok,
        "factual_ok": factual_ok,
        "numeric_ok": numeric_ok if must_nums else None,
        "completeness_ok": completeness_ok,
        "cited_ok": cited_ok if req_pages else None,
        "relevant": relevant,
        "hallucinated": hallucinated,
        "passed": passed,
        "missing_groups": [g for g, h in zip(must_groups, group_hits, strict=False) if not h],
        "missing_numbers": [n for n in must_nums if n.replace(",", "") not in search_space],
        "body_preview": body.replace("\n", " ")[:180],
    }


def run_suite(use_model: bool, output_path: Path, split_filter: str = "all"):
    cases = json.loads(BENCHMARK.read_text(encoding="utf8"))
    if split_filter != "all":
        cases = [c for c in cases if c["split"] == split_filter]
    if use_model and not available():
        raise SystemExit("Ollama qwen2.5:3b is unavailable. Start Ollama or use --offline.")

    results = []
    latencies = []
    for case in cases:
        ctx = {}
        rid = case.get("report_id")
        if case.get("prior_turns"):
            for turn in case["prior_turns"]:
                prev = answer(turn, ctx=ctx, rid=rid, use_model=False)
                ctx = prev.get("context") or {}
        t0 = time.perf_counter()
        res = answer(case["question"], ctx=ctx, rid=rid, use_model=use_model)
        ms = (time.perf_counter() - t0) * 1000
        latencies.append(ms)
        scored = check_case(case, res)
        scored["latency_ms"] = round(ms, 2)
        results.append(scored)

    by_cat = {}
    for r in results:
        by_cat.setdefault(r["category"], []).append(r)

    summary = {
        "mode": "live" if use_model else "offline",
        "split": split_filter,
        "total": len(results),
        "passed": sum(r["passed"] for r in results),
        "failed": sum(not r["passed"] for r in results),
        "intent_accuracy": round(100 * sum(r["intent_ok"] for r in results) / len(results), 2),
        "factual_accuracy": round(100 * sum(r["factual_ok"] for r in results) / len(results), 2),
        "completeness": round(100 * sum(r["completeness_ok"] for r in results) / len(results), 2),
        "relevance": round(100 * sum(r["relevant"] for r in results) / len(results), 2),
        "numeric_accuracy": round(
            100
            * sum(r["numeric_ok"] for r in results if r["numeric_ok"] is not None)
            / max(1, sum(r["numeric_ok"] is not None for r in results)),
            2,
        ),
        "citation_accuracy": round(
            100
            * sum(r["cited_ok"] for r in results if r["cited_ok"] is not None)
            / max(1, sum(r["cited_ok"] is not None for r in results)),
            2,
        ),
        "context_accuracy": round(
            100
            * sum(r["passed"] for r in by_cat.get("multiturn", []))
            / max(1, len(by_cat.get("multiturn", []))),
            2,
        ),
        "hallucinations": sum(r["hallucinated"] for r in results),
        "avg_ms": round(statistics.mean(latencies), 2),
        "median_ms": round(statistics.median(latencies), 2),
        "p95_ms": round(sorted(latencies)[math.ceil(len(latencies) * 0.95) - 1], 2),
        "categories": {},
    }
    for cat, items in by_cat.items():
        summary["categories"][cat] = {
            "total": len(items),
            "passed": sum(r["passed"] for r in items),
            "intent_ok": sum(r["intent_ok"] for r in items),
            "completeness_ok": sum(r["completeness_ok"] for r in items),
            "rate": round(100 * sum(r["passed"] for r in items) / len(items), 1),
        }

    output_path.write_text(
        json.dumps({"summary": summary, "cases": results}, indent=2, ensure_ascii=False),
        encoding="utf8",
    )
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--offline", action="store_true")
    p.add_argument("--split", choices=["all", "dev", "heldout"], default="all")
    p.add_argument("--out", type=Path, default=HERE / "qa_audit_results.json")
    args = p.parse_args()
    run_suite(use_model=not args.offline, output_path=args.out, split_filter=args.split)
