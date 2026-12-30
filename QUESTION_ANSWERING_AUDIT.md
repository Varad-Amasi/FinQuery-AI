# Question-Answering Audit — FinQuery AI

Comprehensive pipeline audit, architectural upgrade, and 200-question evaluation executed on **Windows 11 · AMD Ryzen 9 8945HS · NVIDIA RTX 4050 6 GB · Ollama `qwen2.5:3b`**.

## 1. Pipeline Root Causes Identified

1. **Single-concept glossary bottleneck:** `glossary()` returned only the single longest match (`max()`), dropping 2nd and 3rd concepts in multi-concept questions (`"Explain revenue, gross profit and net profit"`), concept comparisons (`"Revenue vs profit?"`, `"ROE vs ROA"`), and `"Is X the same as Y?"` queries.
2. **Rigid regex gating & scope collisions:** Conceptual questions containing `"consolidated"` and `"standalone"` were rejected by the company scope-conflict guard before checking whether a company was named. Blocking `"their"` inside the glossary path broke `"Explain ROE and ROA with their formulas."`.
3. **Zero typo / shorthand tolerance:** Minor typos and abbreviations (`wat`, `difine`, `proft`, `mrgin`, `revenu`, `captial`, `curent`, `diffrence`, `infy`, `rev`, `consol`) caused routing fallthroughs.
4. **Single-metric comparison limit & missing multi-formula calculations:** Asking for multiple metrics (`"Compare Infosys and TCS revenue, net profit and profit margins for FY2025"`) or multiple formulas (`"Calculate simple interest and compound interest..."`) dropped items or refused. EMI calculations lacked explicit **total payment** and **total interest paid**, and number words (`"five years"`) failed operand extraction.
5. **Growth-direction & multi-turn gaps:** `"fall"`, `"fell"`, `"drop"`, `"rise"`, `"rose"`, and `"decrease"` were missing from the growth matcher (breaking `"Why did Infosys standalone profit fall in FY25?"`). `"previous year"` / `"prior year"` / `"last year"` were not resolved against thread context.
6. **No universal response validation layer:** Responses returned directly without checking concept coverage, entity/metric completeness, calculation schema integrity, citation presence, or unsupported-query numeric safety.
7. **Frontend card note truncation:** `CalculationCard` in `App.tsx` sliced paragraphs starting at index 2, which hid the EMI `"Total payment / Total interest paid"` summary line on 2-paragraph standalone calculation responses.

## 2. Architectural Improvements

- **[backend/nlp.py](backend/nlp.py):** Pure-Python input normalisation converting curly punctuation, unit-adjacent number words (`"five years"` → `"5 years"`), common financial abbreviations, and conservative `difflib` fuzzy spell matching (`cutoff=0.84`, same initial letter, `|Δlen| ≤ 2`) against the domain vocabulary so unknown company names are never corrupted.
- **[backend/answers.py](backend/answers.py):**
  - `glossary_matches()` extracts **all** non-overlapping concepts in mention order, including `"consolidated"` and `"standalone"` aliases in [glossary.psv](data/glossary.psv).
  - `build_concept_response()` preserves single-concept cards and synthesises structured multi-concept explanations and concept comparisons (including unified numerical examples for income-statement, balance-sheet, EBITDA-to-net-profit, ROE/ROA, and current/quick ratio groups).
  - `extract_company_requests()` + `multi_lookup()` support multi-metric company lookups and comparisons with deduplicated citations and full `Decimal` calculation audit trails.
  - `extract_standalone_ops()` handles multi-formula standalone calculations (e.g., simple + compound interest on shared inputs).
  - Enhanced `resolve()` with `"previous year"` / `"prior year"` / `"that company"` resolution and `"fall|fell|drop|rise|rose|decrease"` growth triggers.
- **[backend/finance.py](backend/finance.py):** EMI calculations now append **Total payment** and **Total interest paid** to `steps`, and `from_question()` strips FY tokens before matching numeric operands.
- **[backend/validator.py](backend/validator.py):** Deterministic universal validator (`validate_response()`) checking concept coverage, company/metric coverage, calculation schema integrity, verified citation presence, and unsupported-query numeric safety — with one bounded correction pass before returning.
- **[frontend/src/Cards.tsx](frontend/src/Cards.tsx) & [frontend/src/App.tsx](frontend/src/App.tsx):** Multi-concept Markdown rendering inside `ConceptCard`, and fixed `extraNotes` extraction on `CalculationCard` so total interest paid, contradiction warnings, and report commentary remain visible.

## 3. Evaluation Dataset & Results

- **Dataset:** [qa_benchmark_200.json](evaluation/qa_benchmark_200.json) — **200 unique questions** across 12 categories (101 `dev` / 99 `heldout`). Original 60-question regression suite ([questions.psv](evaluation/questions.psv)) kept frozen and separate.
- **Runner:** [run_qa_audit.py](evaluation/run_qa_audit.py) — deterministic checks for intent, factual accuracy, numeric accuracy, completeness, relevance, citation correctness, context retention, hallucination count, and latency.
- **Raw outputs:** [qa_audit_before.json](evaluation/qa_audit_before.json), [qa_audit_after.json](evaluation/qa_audit_after.json), [qa_audit_live.json](evaluation/qa_audit_live.json), [qa_audit_heldout.json](evaluation/qa_audit_heldout.json).

### Overall Before vs After

| Metric | Target | Before (Offline) | After (Offline) | After (Live `qwen2.5:3b`) | Held-out 99 (Live) |
|---|---:|---:|---:|---:|---:|
| Total passed | — | 144/200 (72.0%) | **200/200 (100.0%)** | **200/200 (100.0%)** | **99/99 (100.0%)** |
| Intent accuracy | ≥ 95% | 93.5% | **100.0%** | **100.0%** | **100.0%** |
| Financial factual accuracy | ≥ 95% | 72.0% | **100.0%** | **100.0%** | **100.0%** |
| Answer completeness | ≥ 95% | 76.5% | **100.0%** | **100.0%** | **100.0%** |
| Answer relevance | — | 98.0% | **100.0%** | **100.0%** | **100.0%** |
| Numerical accuracy | 100% | 90.91% | **100.0%** | **100.0%** | **100.0%** |
| Citation correctness | ≥ 95% | 95.29% | **100.0%** | **100.0%** | **100.0%** |
| Multi-turn context accuracy | — | 90.0% | **100.0%** | **100.0%** | **100.0%** |
| Fabricated financial figures | 0 | 0 | **0** | **0** | **0** |
| Average / Median / P95 (ms) | — | 47.45 / 0.56 / 2.24 | 27.40 / 0.47 / 1.55 | 72.35 / 0.72 / 5.64 | 85.35 / 0.48 / 523.68 |

### Category-Wise Before vs After

| Category | Questions | Before | After (Live `qwen2.5:3b`) |
|---|---:|---:|---:|
| Basic financial definitions | 20 | 20/20 (100.0%) | **20/20 (100.0%)** |
| Multiple-concept explanations | 20 | 0/20 (0.0%) | **20/20 (100.0%)** |
| Financial concept comparisons | 20 | 1/20 (5.0%) | **20/20 (100.0%)** |
| Company-specific financial lookups | 20 | 20/20 (100.0%) | **20/20 (100.0%)** |
| Financial calculations | 25 | 25/25 (100.0%) | **25/25 (100.0%)** |
| Cross-company comparisons | 20 | 20/20 (100.0%) | **20/20 (100.0%)** |
| Financial document analysis | 15 | 15/15 (100.0%) | **15/15 (100.0%)** |
| Multi-turn contextual questions | 20 | 18/20 (90.0%) | **20/20 (100.0%)** |
| Ambiguous & incomplete questions | 10 | 10/10 (100.0%) | **10/10 (100.0%)** |
| Unsupported / unavailable info | 10 | 10/10 (100.0%) | **10/10 (100.0%)** |
| Complex multi-part questions | 10 | 1/10 (10.0%) | **10/10 (100.0%)** |
| Paraphrased & spelling variations | 10 | 4/10 (40.0%) | **10/10 (100.0%)** |

Original 60-question regression ([questions.psv](evaluation/questions.psv)): **60/60 succeeded · 30/30 financial · 30/30 numeric · 30/30 citation · 30/30 retrieval**.

## 4. Remaining Limitations

- Open-ended document analysis (`rag` vs `passages`) occasionally falls back conservatively to closest retrieved excerpts when `qwen2.5:3b` emits digits or low lexical overlap against the source chunk.
- Verified company facts remain limited to Infosys and TCS annual INR statements (FY2024–25) plus user-reviewed PDF uploads (no OCR for scans).
- Multi-part numerical examples cover core accounting relationships deterministically; arbitrary unseen financial textbook concepts outside the 60-entry glossary rely on document RAG rather than general LLM world knowledge (to prevent hallucinations).
- Evaluation scores reflect the curated 200-question benchmark (including the 99-question held-out split); unseen real-world phrasing outside supported financial scope can still require clarification.
