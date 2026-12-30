# Implementation notes

## Code map

| Path | Responsibility |
|---|---|
| backend/main.py | Typed HTTP requests, streaming, cancellation, thread history, document review and settings |
| backend/db.py, backend/migrations | SQLAlchemy transaction boundaries, SQLite schema versions, foreign keys and FTS triggers |
| backend/documents.py | PDF extraction, table provenance, candidate generation and approved report import |
| backend/prepare.py | Repeatable local downloads, digest validation and embedding generation |
| backend/retrieval.py | Sentence Transformers, hybrid search, local inference and evidence validation |
| backend/answers.py | Intent rules, contextual references, glossary, reviewed facts, comparisons and citations |
| backend/finance.py | Decimal arithmetic, units, validation and display |
| frontend/src/App.tsx | React chat shell, navigation, thread URL, composer, streaming and answer controls |
| frontend/src/Panels.tsx | Report library, review form, preferences and calculator |
| frontend/src/Pdf.tsx, Chart.tsx | Lazy-loaded PDF.js viewer and Recharts visualisations |
| frontend/src/api.ts | Multipart upload progress and incremental NDJSON reader |
| evaluation/run.py | Paired evaluation and per-question measurements |

## Data processing

1. The server validates the PDF extension, magic bytes and byte limit. SHA-256 identifies duplicates. Each upload is stored under a generated ID and processed by a background task. A crash leaves the report in an error state on the next launch.
2. pdfplumber extracts text, table grids and bounds. Repeated top and bottom lines are removed from passage text while retaining scale clues. Each extracted table row is also indexed with its column headings. The full untouched PDF remains available for review. The reviewed public statements use pdfplumber for their source rows and PDFium for text on other pages.
3. A chunk starts at approximately 180 words, uses up to 30 words of overlap and shortens to fit the encoder’s 256-token budget including special tokens. Boundaries favour sentence endings. Vectors are normalised float32 arrays. SQLite stores one per passage alongside the model version.
4. An uploaded value is a candidate. The reviewer must inspect the source and confirm the label, period, scope and unit. Corrections invalidate prior answers using the report. The reviewed public records are read-only in the UI.
5. Chat state stores resolved company names, fiscal years, scope and metric. The router uses English patterns and aliases. Follow-ups inherit earlier selections. A new chat or a different selected document starts a new context. A missing year never falls back to the nearest available year.

## Local inference

MiniLM runs on CPU with at most six PyTorch threads. This leaves the laptop GPU available to Ollama. The Qwen request uses temperature zero, seed 7, a 4,096-token context and up to 180 output tokens. The launcher requests one parallel Ollama generation. GPU placement remains under Ollama’s control.

The application retrieves from the selected report using filtered FTS5 and NumPy cosine similarity. Short issuer and period aliases expand before search. It drops duplicate text and passages with recognisable embedded instructions. The constrained model returns an answer and a list of supplied IDs. The API rejects missing or unknown IDs, numerical claims, advice language and low textual overlap. It will offer the evidence for inspection when a response fails validation or the model is offline. Qualitative explanations can still be wrong. Always check the excerpt.

A direct verified lookup bypasses generation. A question about a possible cause first checks the reported movement, then looks for explicit explanatory language. Missing evidence is disclosed. This separation keeps the calculator and verified lookups available if inference fails.

## Financial conventions

All user-entered rates are percentages. Calculations use Decimal with local precision 80 and round half up to two decimal places for display. A lakh equals 100,000 rupees and a crore equals 10,000,000 rupees. No exchange rates are assumed.

| Operation | Formula or convention |
|---|---|
| Revenue and profit growth | 100 × (current − previous) ÷ previous. A non-positive base returns the absolute change with an explanation. |
| Net, gross and operating margins | 100 × corresponding profit ÷ operating revenue. Net profit means total profit after tax. |
| ROE and ROA | 100 × net profit ÷ average equity or assets. Reviewed company calculations use the mean of the opening and closing balances. |
| Debt to equity | Interest-bearing debt ÷ equity |
| Current ratio | Current assets ÷ current liabilities |
| Quick ratio | (Current assets − inventory) ÷ current liabilities. Assumes other current assets are liquid. |
| Basic EPS | Earnings available to ordinary shareholders in rupees ÷ weighted average shares |
| CAGR | 100 × ((final ÷ initial) raised to the power of 1 ÷ years − 1) |
| ROI | 100 × (proceeds − cost) ÷ cost |
| Simple interest | Principal × annual percentage rate × years ÷ 100 |
| Compound interest | Principal × ((1 + annual percentage rate ÷ 100) raised to years − 1), compounded annually |
| EMI | Principal × r ÷ (1 − (1 + r) raised to −n) |
| SIP future value | Beginning-of-month payment × ((1 + r) raised to n − 1) × (1 + r) ÷ r |
| Absolute change and margin change | Current minus previous in the same scale, or percentage points for margins |

Here r is the annual percentage rate divided by 1,200 and n is a whole number of months. Zero-rate EMI divides principal by n. Zero-rate SIP multiplies the payment by n. These are constant-rate illustrations without fees or tax.

The chat recognises common ordered input patterns. The calculator form exposes exact operand names and is safer for complicated wording. Company formulas are limited to operands available in approved rows. For example, the standalone calculator accepts EPS inputs even when a company EPS lookup has no approved source.

## Known boundaries

- Annual company data is limited to reviewed INR cells. Some questions need a different year, quarterly statements or metrics outside the CSV.
- Text extraction cannot reliably interpret arbitrary multi-column layouts, rotated scans or ambiguous units. Review forms do not perform OCR.
- The compact English intent parser cannot resolve every alias or combination of questions. Use one metric per turn. The model’s claim filters are heuristic.
- SQLite and an in-process job queue suit a single student. There is no multi-user isolation, remote service management or distributed cancellation.
- A PDF is untrusted input. Use documents you are permitted to process. Avoid sensitive files on shared computers. Reports are retained until deleted through the document library.
