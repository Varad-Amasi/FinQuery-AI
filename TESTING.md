# Testing FinQuery AI

## Reproduce from the repository root

Use a completed Windows setup. The backend tests read public report rows from the prepared corpus into a temporary database. The browser tests create a separate workspace under `.local/browser-test` and start a local QA server on port 8092. Close any earlier QA server first.

```powershell
.\.venv\Scripts\python.exe -X utf8 -m pytest -q
.\.venv\Scripts\python.exe -X utf8 tests\restart_check.py
.\.venv\Scripts\python.exe -X utf8 -m tests.live_model
Set-Location frontend
npm run build
npm test
npm run e2e
```

The standard Windows browser target is installed Microsoft Edge. For Chromium, use `npx playwright install chromium` and set `$env:PLAYWRIGHT_CHANNEL='chromium'` before `npm run e2e`. The optional walkthrough runs with `$env:RECORD_DEMO='1'` and `npm run e2e`. Clear that variable for the regular suite. The walkthrough writes [demo.webm](docs/demo.webm). Screenshots use synthetic PDF pages or public financial values.

The restart check terminates its own disposable server, starts a second process, reopens the same thread and verifies both a compound interest answer and its stored operands. The live-model check separately uploads the synthetic Orchard report, asks about spoilage and checks the generated answer and source page. It requires Qwen and Ollama.

## Coverage

- Backend tests cover all calculator operations, zero and negative bases, rate and scale handling, incompatible periods and accounting scopes, lookup accuracy, reviewed source rows, missing values, citations, retrieval, uploads, table extraction, rejection of blank and invalid files, duplicate detection, history, cancellation and deletion.
- Vitest isolates component state and simulates the HTTP boundary. Playwright uses the production frontend and actual local FastAPI endpoints. The cancellation regression deliberately holds a real completed network response until Stop is pressed. This reproduces the race between server completion and browser delivery.
- The browser suite exercises the chat at 390, 768 and 1440 pixels, both themes, PDF.js source opening, attachment review, charts, calculator, search, saved chats, renaming, copying, regeneration and deletion.
- The clean installation check used an isolated source copy and virtual environment, the locked dependencies, a cached MiniLM snapshot and local copies of the official exchange PDFs. Both automatic filing downloads were additionally run and verified against their SHA-256 digests.

## Evaluation protocol

```powershell
.\.venv\Scripts\python.exe -X utf8 -m evaluation.run --variant both
```

Use `--variant B` for a repeat without Qwen or `--variant A` for the local generative baseline. The script excludes personal uploads. [questions.psv](evaluation/questions.psv) contains 60 prompts with expected values, source pages and operands. [development.txt](evaluation/development.txt) lists 20 earlier development prompts. No training or fine-tuning occurs.

**A** builds an in-memory FTS5 index over public report text and glossary entries, excluding the short descriptions derived from approved rows. The top four keyword hits and any previous question go to Qwen. Its structured output is scored without a calculator or approved-value lookup. **B** runs the production router, glossary, reviewed facts and Decimal calculator. On these questions B uses structured or deterministic routes. A separate hybrid-search probe measures page retrieval at four results for the 30 financial cases. Open-ended generation is exercised separately in the live-model test.

- Financial correctness requires the expected company, scope, year, unit and value. The numerical score alone checks the value. Lookups are exact. Computations allow ±0.01 in the stated unit.
- Citation coverage requires the expected page set and operand values. A is checked against the cited rendered passage text. B is checked against the cited fact records, including matching scopes, cell strings and coordinates. These automated checks cannot prove that every free-form claim follows from the report.
- Retrieval measures whether all required reference pages appear in the first four passages. It is independent of the final answer. Two-page ratios are counted as misses if either page is absent.
- Definitions use a short required-term checklist. Equivalent paraphrases can fail. Follow-ups are scored against the linked target after one supplied prior turn. The comparison follow-up checks the second issuer. A chart request additionally requires a chart flag. Abstention accepts either a refusal or a clarification without a value.
- Latencies are local engine times, including model inference where invoked. They exclude browser rendering, the chat stream’s pacing, separate retrieval probes, dataset preparation and the standalone warm-up request. The 95th percentile is nearest-rank. A model already loaded by Ollama can shorten warm-up.
- These are project regression cases. Retrieval alias and filtering changes were tested against the same sheet, so the measurements are not an independent estimate of accuracy on unseen documents. Both systems have access to the same public reports and glossary. The comparison measures a combined architectural change and does not isolate the effect of any individual component.

## Verified Results Summary

Full breakdown and representative errors: [evaluation/RESULTS.md](evaluation/RESULTS.md) · [results-A.json](evaluation/results-A.json) · [results-B.json](evaluation/results-B.json).

| Metric | Variant A (FTS5 + Qwen2.5:3b) | Variant B (Hybrid + Facts + Decimal) |
|---|---:|---:|
| Lookup / Calculation | 0/15 · 0/15 | 15/15 · 15/15 |
| Definition / Follow-up / Unsupported | 8/10 · 0/10 · 6/10 | 10/10 · 10/10 · 10/10 |
| Financial answer / numeric / citation | 0/30 · 0/30 · 0/30 | 30/30 · 30/30 · 30/30 |
| Required-page retrieval @ 4 | 5/30 (16.67%) | 30/30 (100.00%) |
| Succeeded / Failed | 59 / 1 | 60 / 0 |
| Avg / Median / P95 latency (ms) | 991.55 / 941.51 / 1,605.76 | 0.83 / 0.86 / 1.21 |

Formula-aware multi-query retrieval in `backend/retrieval.py` resolved the multi-page Infosys consolidated current-ratio miss (pages 275 and 276), raising retrieval from 29/30 (96.67%) to 30/30 (100.00%).

### Live Ollama & GPU Check

Verified on AMD Ryzen 9 8945HS + NVIDIA GeForce RTX 4050 Laptop GPU (6 GB VRAM):

- `qwen2.5:3b` loaded **100% GPU** (`llamacpp`, `CONTEXT 4096`, `2.2 GB` VRAM reported by `ollama ps`; GPU memory rose from 1,088 MiB to 3,245 MiB).
- `tests.live_model` (cold start including upload, MiniLM embedding, and live generation): **passed in 4.71 s**.
- Warm live RAG generation: **0.94–1.01 s** (TCS summary RAG, Infosys risk RAG, EBITDA tutor prompt).

## 200-Question QA Audit

Full audit report: [QUESTION_ANSWERING_AUDIT.md](QUESTION_ANSWERING_AUDIT.md) · Dataset: [qa_benchmark_200.json](evaluation/qa_benchmark_200.json) · Runner: [run_qa_audit.py](evaluation/run_qa_audit.py).

```powershell
.\.venv\Scripts\python.exe -X utf8 -m evaluation.run_qa_audit --out evaluation/qa_audit_live.json
```

| Metric | Before (Offline) | After (Live `qwen2.5:3b`) | Held-out 99 (Live) |
|---|---:|---:|---:|
| Passed | 144/200 (72.0%) | **200/200 (100.0%)** | **99/99 (100.0%)** |
| Intent / Completeness / Numeric / Citation | 93.5% / 76.5% / 90.91% / 95.29% | **100% / 100% / 100% / 100%** | **100% / 100% / 100% / 100%** |
| Fabricated financial figures | 0 | **0** | **0** |
| Avg / Median / P95 (ms) | 47.45 / 0.56 / 2.24 | 72.35 / 0.72 / 5.64 | 85.35 / 0.48 / 523.68 |
