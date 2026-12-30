# FinQuery AI — Professor Demonstration Guide

A concise, reliable walkthrough for an academic presentation or viva (3–5 minutes), paired with talking points explaining the engineering choices behind **FinQuery AI — A RAG-Based Financial Question Answering Chatbot**.

---

## Live Demonstration Sequence

Start the app using `.\start.bat` and open **http://127.0.0.1:8000**.

1. **Welcome screen & system health (15 s)**
   - Point out the clean ChatGPT-style conversational interface, collapsible sidebar, report selector, light/dark toggle, and educational disclaimer.
   - Open **Settings** briefly to show live local status: `qwen2.5:3b · Available` and `MiniLM · Installed`.
2. **Financial knowledge (20 s)**
   - Ask: **`Explain EBITDA in simple terms.`**
   - Highlights: curated glossary definition, plain-English illustration, reference link chip, Copy and Regenerate buttons.
3. **Verified financial lookup & PDF citation (35 s)**
   - Ask: **`What was Infosys's consolidated revenue in FY25?`**
   - Expected: **₹1,62,990 crore** with clickable chip `Infosys FY2025 · p. 31`.
   - Click the chip to open the PDF.js drawer showing the exact highlighted cell on **page 31 (printed page 58)** of the Board's report. Note that any draft typed in the composer is preserved.
4. **Conversational memory & calculation transparency (35 s)**
   - Ask: **`How much did it grow?`** (without repeating company or year).
   - Expected: **6.06%** (`₹1,53,670 → ₹1,62,990 crore`), context bar `Infosys · consolidated · FY2025`.
   - Expand **Show calculation** to reveal exact formula, operands, scale, and absolute change (`₹9,320 crore`).
   - Ask: **`What about standalone?`** → recalculates **5.94%** on parent-company figures (`₹1,28,933 → ₹1,36,592 crore`).
5. **Multi-page financial ratio (25 s)**
   - Ask: **`What was Infosys's current ratio in FY2025?`**
   - Expected: **2.27×** citing **both** `p. 275` (current assets) and `p. 276` (current liabilities) of the consolidated balance sheet.
6. **Cross-company comparison & chart (30 s)**
   - Ask: **`Compare Infosys and TCS revenue for FY2025.`**
   - Expected: Markdown comparison table (`₹1,62,990 crore` vs `₹2,55,324 crore`) and interactive Recharts bar chart.
   - Toggle dark mode to show contrast and responsive polish.
7. **Abstention on missing data (20 s)**
   - Ask: **`What was Infosys revenue in FY2021?`**
   - Expected: Clear refusal acknowledging that FY2021 is absent from the reviewed dataset—no invented numbers.
8. **Uploaded PDF + Live Ollama RAG (45 s)**
   - Click **Attach PDF** and upload [orchard.pdf](data/fixtures/orchard.pdf) (a synthetic classroom report).
   - Wait for `ready` status, then ask: **`How did Orchard Foods reduce spoilage?`**
   - Expected: Live `qwen2.5:3b` badge and grounded answer (*"Orchard Foods reduced spoilage by investing in refrigerated trucks."*) citing `orchard.pdf · p. 1`. Click the chip to open the source page.
   - Optionally delete `orchard.pdf` from **Financial documents** afterward to show citation invalidation.
9. **Persistence (15 s)**
   - Bookmark a chat, refresh the browser, and reopen it from **Saved conversations**. (Multi-process server restart persistence is also verified by `tests/restart_check.py`.)

---

## Core Talking Points

- **Problem statement:** Annual reports routinely show multiple valid "revenue" numbers (standalone vs. consolidated, FY2024 vs. FY2025, different units/scales). Students and general-purpose chatbots often mix scopes, pick wrong rows, or hallucinate arithmetic.
- **Proposed solution:** FinQuery AI combines (1) a curated, auditable dataset of annual report facts, (2) a formula-aware hybrid RAG pipeline (SQLite FTS5 + MiniLM cosine similarity + reciprocal rank fusion), (3) deterministic Python `Decimal` arithmetic, and (4) local `qwen2.5:3b` generation via Ollama.
- **Why RAG?** Grounding answers in retrieved PDF excerpts lets the chatbot handle arbitrary uploaded documents while keeping every claim traceable to a specific page.
- **Why Ollama (`qwen2.5:3b`)?** Runs 100% locally on a laptop RTX 4050 GPU (~2.2 GB VRAM) with zero API cost, offline privacy for uploaded PDFs, and ~1 second warm RAG latency.
- **Why deterministic calculations?** Small LLMs are unreliable at multi-step financial arithmetic, Indian comma grouping, and rounding. Python `Decimal` (80-digit local context, half-up rounding only at display) guarantees exact reproducibility and step-by-step auditability.
- **How the dataset was prepared:** Exchange filings for Infosys and TCS (FY2024–25) are SHA-256 verified against [filings.json](data/filings.json). 78 cells across standalone and consolidated statements are recorded in [reviewed.csv](data/reviewed.csv) with exact cell coordinates and excerpts.
- **How citations work:** Every verified fact stores its report ID, PDF page, printed page label, accounting scope, original cell string, and normalised bounding rectangle. PDF.js renders the page client-side and highlights the exact cell. RAG passages store chunk IDs and page numbers validated against the retrieved set.
- **Difference from a general-purpose chatbot:** FinQuery AI refuses unsupported periods/companies/trading advice, tracks accounting scope and fiscal year explicitly across turns, verifies qualitative LLM output against supplied excerpts, separates numbers from prose, and shows exact source pages and formulas inline.
- **Evaluation methodology & actual results:** Paired 60-question benchmark ([questions.psv](evaluation/questions.psv); full report in [RESULTS.md](evaluation/RESULTS.md)):
  - **Variant A (FTS5 + Qwen2.5:3b baseline):** 0/30 financial accuracy, 0/30 citations, 5/30 required-page retrieval, 8/10 definitions, 0/10 follow-ups, 6/10 unsupported, 59/60 valid JSON, 991.5 ms avg / 941.5 ms median / 1,605.8 ms P95.
  - **Variant B (Hybrid RAG + Verified Facts + Decimal Math):** 30/30 financial accuracy, 30/30 citations, **30/30 required-page retrieval**, 10/10 definitions, 10/10 follow-ups, 10/10 unsupported, 60/60 succeeded, 0.83 ms avg / 0.86 ms median / 1.21 ms P95 (structured routes; live Qwen RAG runs in ~1 s warm on open-ended document questions).
- **Known limitations:** Two reviewed issuers (Infosys and TCS), annual INR statements only (FY2024–25), text-based PDFs only (no OCR for scans), heuristic grounding checks cannot formally prove entailment of free-form prose, and single-user local SQLite architecture without multi-user auth.
