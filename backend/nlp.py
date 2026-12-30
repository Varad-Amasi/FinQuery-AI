"""Lightweight natural-language normalisation, number words, and fuzzy spell tolerance."""

import difflib
import re

# Standard domain abbreviations and common chat shorthand.
ABBREVIATIONS = {
    "wat": "what",
    "wht": "what",
    "difine": "define",
    "defne": "define",
    "defin": "define",
    "expln": "explain",
    "explian": "explain",
    "diffrence": "difference",
    "diference": "difference",
    "compair": "compare",
    "calclate": "calculate",
    "calculat": "calculate",
    "consol": "consolidated",
    "consoldated": "consolidated",
    "stndalone": "standalone",
    "standalne": "standalone",
    "rev": "revenue",
    "revenu": "revenue",
    "proft": "profit",
    "porfit": "profit",
    "mrgin": "margin",
    "maring": "margin",
    "captial": "capital",
    "capial": "capital",
    "curent": "current",
    "currnt": "current",
    "liabilites": "liabilities",
    "liabilties": "liabilities",
    "assts": "assets",
    "ebidta": "ebitda",
    "ebitdaa": "ebitda",
    "equty": "equity",
    "depreciaton": "depreciation",
    "amortizaton": "amortization",
    "amortisaton": "amortisation",
    "divdend": "dividend",
    "infy": "infosys",
    "infsys": "infosys",
}

NUMBER_WORDS = {
    "one": "1",
    "two": "2",
    "three": "3",
    "four": "4",
    "five": "5",
    "six": "6",
    "seven": "7",
    "eight": "8",
    "nine": "9",
    "ten": "10",
    "eleven": "11",
    "twelve": "12",
    "fifteen": "15",
    "twenty": "20",
    "thirty": "30",
}

PROTECTED = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "did", "do", "does",
    "for", "from", "fy", "had", "has", "have", "how", "in", "is", "it", "its",
    "me", "my", "no", "not", "now", "of", "on", "or", "pat", "pbt", "pe", "pp",
    "roe", "roa", "roi", "eps", "emi", "sip", "etf", "fcf", "usd", "eur", "gbp",
    "inr", "tcs", "same", "show", "tell", "that", "the", "them", "they", "this",
    "to", "us", "vs", "was", "we", "were", "what", "when", "which", "who", "why",
    "with", "work", "year", "years", "month", "months", "both", "mean", "means",
    "wipro", "reliance", "apple", "google", "microsoft", "amazon", "tesla",
    "hdfc", "icici", "hcl", "nvidia", "meta", "bajaj", "accenture", "ibm",
    "ebit", "ebitda", "cagr", "sale", "sales", "buy", "sell", "live", "price",
    "gross", "net", "debt", "loan", "bond", "cash", "flow", "tax", "cost",
    "stock", "share", "rate", "fund", "term", "risk", "high", "low", "grow",
    "grew", "fall", "fell", "rise", "rose", "drop", "give", "find", "list",
    "lakh", "crore", "rupee", "rupees", "only", "used", "uses", "also", "more",
    "less", "paid", "over", "into", "than", "then", "each", "plus", "total",
    "about", "after", "before", "their", "there", "these", "those", "could",
    "would", "should", "using", "value", "values", "ratio", "ratios", "chart",
    "graph", "report", "reports", "annual", "change", "prior", "simple", "terms",
    "words", "plain", "english", "example", "between", "compare", "explain",
    "define", "please", "growth", "profit", "margin", "income", "assets",
    "equity", "revenue", "turnover", "current", "quick", "working", "capital",
    "balance", "sheet", "interest", "compound", "dividend", "market", "credit",
    "score", "deposit", "savings", "mutual", "fixed", "liquid", "infosys",
    "standalone", "consolidated", "financial", "statements", "liabilities",
    "quarter", "quarterly", "monthly", "today", "latest", "forecast", "predict",
    "guaranteed", "recommend", "invest", "target", "return", "returns",
}


def build_vocab(glossary_items):
    vocab = set(PROTECTED)
    for item in glossary_items:
        for phrase in [item["term"], *item["aliases"].split(",")]:
            for tok in re.findall(r"[a-z]{4,}", phrase.lower()):
                vocab.add(tok)
    return sorted(vocab)


def normalize_text(raw: str, vocab: list[str] | None = None) -> str:
    """Normalise punctuation, shorthand, number words, and minor typos."""
    t = raw.lower().replace("’", "'").replace("–", "-").replace("—", " - ").strip()
    t = re.sub(r"[?!]{2,}", "?", t)

    # Convert number words immediately before financial/time units.
    num_pat = r"\b(" + "|".join(NUMBER_WORDS) + r")(?=\s+(?:years?|months?|lakhs?|crores?|rupees?|percent|%)\b)"
    t = re.sub(num_pat, lambda m: NUMBER_WORDS[m.group(1)], t)

    def fix_token(match: re.Match) -> str:
        tok = match.group(0)
        if tok in ABBREVIATIONS:
            return ABBREVIATIONS[tok]
        if tok in PROTECTED or len(tok) < 5 or not vocab:
            return tok
        # Avoid altering company names or already-valid financial vocabulary.
        if tok in vocab:
            return tok
        # Fuzzy match only for single-token typos close to domain vocabulary.
        candidates = difflib.get_close_matches(tok, vocab, n=1, cutoff=0.84)
        if candidates and abs(len(candidates[0]) - len(tok)) <= 2:
            # Guard against corrupting unknown company names into unrelated financial terms.
            if candidates[0][0] == tok[0]:
                return candidates[0]
        return tok

    t = re.sub(r"\b[a-z]{2,}\b", fix_token, t)
    return re.sub(r"\s+", " ", t).strip()
