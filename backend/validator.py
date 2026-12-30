"""Universal deterministic response validator with bounded correction metadata."""

import re


def validate_response(
    question: str,
    result: dict,
    *,
    expected_concepts: list[str] | None = None,
    expected_companies: list[str] | None = None,
    expected_metrics: list[str] | None = None,
    is_unsupported: bool = False,
) -> tuple[bool, list[str]]:
    """Return (ok, issues) checking completeness, grounding, calculations and citations."""
    issues = []
    body = (result.get("body") or "").strip()
    low = body.lower()
    kind = result.get("kind", "")
    sources = result.get("sources") or []
    calcs = result.get("calculations") or []

    if not body:
        return False, ["empty_response"]

    # 1. Unsupported / safety guard: never return verified/fabricated figures.
    if is_unsupported:
        if kind in ("verified", "extracted", "calculation"):
            issues.append("unsupported_returned_verified")
        if re.search(r"₹\s*\d", body) and kind != "clarify":
            issues.append("unsupported_numeric_claim")

    # 2. All requested glossary concepts must be addressed in multi-concept responses.
    if expected_concepts and kind in ("definition", "rag"):
        for term in expected_concepts:
            if term.lower() not in low:
                # Accept common stem overlap (e.g. amortisation/amortization).
                stem = term.lower()[:6]
                if stem not in low:
                    issues.append(f"missing_concept:{term}")

    # 3. Every requested company must appear in verified/extracted comparisons.
    if expected_companies and kind in ("verified", "extracted"):
        for comp in expected_companies:
            if comp.lower() not in low:
                issues.append(f"missing_company:{comp}")

    # 4. Every requested metric must appear in multi-metric comparisons.
    if expected_metrics and kind in ("verified", "extracted"):
        for metric in expected_metrics:
            key = metric.replace("owners profit", "attributable").replace("profit", "profit")
            tokens = [w for w in key.split() if len(w) >= 3]
            if tokens and not any(tok in low for tok in tokens):
                issues.append(f"missing_metric:{metric}")

    # 5. Calculation schema integrity.
    for c in calcs:
        if not c.get("result") or not c.get("formula") or not c.get("steps"):
            issues.append("incomplete_calculation")
            break

    # 6. Verified/extracted company responses must carry at least one citation.
    if kind in ("verified", "extracted") and not sources:
        issues.append("missing_citation")

    return len(issues) == 0, issues
