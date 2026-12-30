# Evaluation Results — FinQuery AI

Paired comparison executed on the frozen 60-question benchmark ([questions.psv](questions.psv)) using the same public Infosys and TCS FY2024–25 annual reports and finance glossary. No model training or fine-tuning was performed, and no expected answers were modified.

## Environment

- **OS:** Windows 11
- **CPU:** AMD Ryzen 9 8945HS
- **GPU:** NVIDIA GeForce RTX 4050 Laptop GPU (6,141 MiB VRAM)
- **Local LLM:** `qwen2.5:3b` via Ollama (100% GPU, ~2.2 GB VRAM footprint, `num_ctx=4096`, `temperature=0`, `seed=7`)
- **Embedding model:** `all-MiniLM-L6-v2` (snapshot `1110a243`, running on CPU)

## Summary Comparison

| Metric | Variant A (FTS5 Keyword + Qwen2.5:3b) | Variant B (Hybrid RAG + Verified Facts + Decimal Math) |
|---|---:|---:|
| Lookup (15) | 0/15 | 15/15 |
| Calculation (15) | 0/15 | 15/15 |
| Definition (10) | 8/10 | 10/10 |
| Follow-up (10) | 0/10 | 10/10 |
| Unsupported / Ambiguous (10) | 6/10 | 10/10 |
| **Financial answer accuracy (30)** | **0/30 (0.00%)** | **30/30 (100.00%)** |
| **Numerical accuracy (30)** | **0/30 (0.00%)** | **30/30 (100.00%)** |
| **Citation correctness (30)** | **0/30 (0.00%)** | **30/30 (100.00%)** |
| **Required-page retrieval @ 4 (30)** *(retrieval-only)* | **5/30 (16.67%)** | **30/30 (100.00%)** |
| Succeeded responses | 59/60 | 60/60 |
| Failed / invalid JSON responses | 1/60 | 0/60 |
| Unsupported hallucinated values | 0/10 | 0/10 |
| Wrong financial outputs | 30/30 | 0/30 |
| Warm-up time (s) | 0.611 *(model already loaded)* | 5.094 *(MiniLM CPU load)* |
| Average latency (ms) | 991.545 | 0.825 |
| Median latency (ms) | 941.512 | 0.857 |
| P95 latency (ms) | 1,605.761 | 1.214 |

Machine-readable outputs: [results-A.json](results-A.json) and [results-B.json](results-B.json).

> **Note on retrieval vs. answer accuracy:** Retrieval (`required-page retrieval @ 4`) is measured separately from final answer accuracy. For two-page ratios (e.g., Infosys consolidated and standalone current ratio, where current assets and current liabilities sit on consecutive balance-sheet pages), both pages must appear in the top 4 hits to count as a pass.

> **Note on latency and live LLM usage:** On structured lookups, calculations, definitions, and follow-ups, Variant B intentionally routes through verified database records, the reviewed glossary, and Python `Decimal` arithmetic—avoiding unnecessary LLM calls and producing sub-millisecond engine latency (0.86 ms median). Open-ended RAG questions (e.g., uploaded PDF Q&A and report summaries) invoke live `qwen2.5:3b` on the RTX 4050 GPU (~4.71 s cold start including upload/embedding in `tests.live_model`; ~0.94–1.01 s warm RAG latency).

## Representative Variant A Errors

1. **Cross-company keyword contamination (Case 1 — Infosys consolidated FY25 revenue):** Unfiltered FTS5 keyword search matched frequent terms (`revenue`, `operations`, `consolidated`) and returned 4 TCS pages instead of Infosys. Without a company-matching passage, `qwen2.5:3b` fell back to returning a generic `define` response.
2. **Dense statement noise & missing row extraction (Case 10 — TCS standalone FY25 total assets):** Page 253 appeared at rank 1, but ranks 2–4 were Notes pages. The 3B model failed to extract the total assets figure from the raw table text and replied `"define"` stating the figure was absent.
3. **Structured JSON truncation (Case 49 — Comparison follow-up):** `qwen2.5:3b` began writing a verbose narrative comparison, hit the 180-token generation cap mid-object, and emitted invalid JSON (`action: "invalid"`).
4. **Checklist false negative on paraphrases (Case 39 — Dividend definition):** Qwen wrote an accurate explanation using `"distributed to shareholders"`, which failed the strict substring checklist expecting `"distribution"`. The checklist was kept unchanged to preserve reproducible scoring.

## Why Variant B Outperforms Variant A

1. **Report, scope, and fiscal-year filtering** prevents cross-company and cross-period contamination before ranking.
2. **Formula-aware multi-query retrieval** decomposes multi-input ratios (e.g., `current ratio` → `total current assets` and `total current liabilities`), runs hybrid FTS5 + MiniLM cosine rank fusion independently per input, and merges top distinct pages round-robin. This resolved the previous multi-page Infosys current-ratio miss, raising complete required-page retrieval from **29/30 (96.67%)** to **30/30 (100.00%)**.
3. **Verified financial records and `Decimal` arithmetic** eliminate LLM extraction errors, rounding drift, and unit mismatches, while preserving full intermediate precision (e.g., margin change rounds only at final display).
4. **Explicit thread context and abstention guards** resolve follow-ups (`"How much did it grow?"`, `"What about standalone?"`) deterministically and decline unsupported years, companies, currencies, and trading advice.

## Threats to Validity

- These 60 questions are project regression cases. Retrieval alias and multi-query improvements were validated against the same benchmark, so 30/30 retrieval and 30/30 financial accuracy should not be interpreted as accuracy on arbitrary unseen filings.
- The comparison evaluates the combined hybrid architecture versus the keyword+LLM baseline rather than isolating each individual component.
- Automated citation checks confirm that expected pages, scopes, original cell strings, and bounding boxes are attached; they cannot formally prove entailment of free-form LLM prose.
