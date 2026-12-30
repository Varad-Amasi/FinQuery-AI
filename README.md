# FinQuery AI

**A RAG-Based Financial Question Answering Chatbot**  
Artificial Intelligence in FinTech · Windows · local, single-user application

Ask about the Infosys and Tata Consultancy Services annual reports for FY2024 and FY2025. Open a cited source page, switch accounting scope and inspect the calculation behind an answer. Upload another PDF to search its text and review its financial values.

![FinQuery welcome screen](docs/welcome.png)

[Watch the short demo](docs/demo.webm) · [Comparison](docs/comparison.png) · [Calculation](docs/growth.png) · [PDF review](docs/reviewed-source.png) · [Dark mobile view](docs/mobile.png)

## Run on Windows 11

Install Python 3.12 x64 with the Python launcher, Git and Node.js 24 LTS. Have WinGet available or install [Ollama for Windows](https://ollama.com/download/windows) first. Use PowerShell in a writable folder. The initial setup needs a network connection and several GB of free space.

```powershell
git clone https://github.com/Varad-Amasi/FinQuery-AI.git
Set-Location FinQuery-AI
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
.\start.bat
```

Setup creates `.venv`, installs the lockfiles, builds the frontend, initialises SQLite, downloads MiniLM and the exchange filings, imports reviewed data, and prepares Qwen2.5 3B in Ollama. The normal startup only uses local resources. Double-click **start.bat** on subsequent runs. Open [FinQuery](http://127.0.0.1:8000) or the [API explorer](http://127.0.0.1:8000/docs). Press Ctrl+C in the server terminal to stop the app. Ollama can continue running independently.

- To check local inference, open **Settings**. It reports the availability of Qwen and MiniLM. Use **Financial documents** to see which PDFs and verified rows are available.
- For a setup without Ollama, pass `-SkipOllama` to setup and start. Document search returns passages for inspection. Reviewed lookups, comparisons, the glossary and calculations still work.
- To customise paths or the 25 MB upload limit, copy `.env.example` to `.env` before setup. The default data location is `.local/data`. Keep this directory private. See [dataset instructions](DATASET.md) for the exact manual download fallback.
- If port 8000 is occupied, run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start.ps1 -Port 8010`. Use one server per data directory. Keep the app and Ollama bound to localhost.

## Three-minute demonstration

1. Ask **What was Infosys’s consolidated revenue in FY25?** Open the citation. Find the highlighted amount on page 31 of the exchange PDF, printed page 58.
2. Ask **How much did it grow?** Expand the calculation and check both year columns. Ask **What about standalone?** to switch to the parent-company figures.
3. Ask **Compare it with TCS.** Hover over the bars. Save the chat, start another and reopen it from Saved conversations.
4. Ask **What was Infosys revenue in FY2021?** The reviewed dataset does not cover that year.
5. Attach [orchard.pdf](data/fixtures/orchard.pdf), a fictional classroom report. Ask **How did the company reduce spoilage?** Inspect the supporting text on page 1.
6. Open **Financial documents → Review values** for Orchard. Check the first revenue row against page 2, enter Orchard Foods, consolidated, FY2025, INR crore and 120. Approve and ask **What was FY25 revenue?**

Try **Explain EBITDA in simple terms**, **Compare Infosys and TCS net profit margin for FY25**, **Calculate EMI on 10 lakh for 10 years at 9%**, or **Summarise an annual report** with a report selected.

## Coverage and limits

- English, annual INR figures, one selected report per chat, two reviewed Indian issuers. The default company basis is consolidated FY2025. A specific company, year or scope in the question overrides inherited context when compatible with the selected report.
- Text-based PDFs only. Scanned PDFs require external OCR. Complex table layouts may be misread. Always compare candidate numbers against the PDF before approving them. Personal uploads are kept locally.
- This is educational software. It has no live prices, portfolio access, investment guarantees or personalised trade recommendations. Verify figures and model-generated explanations against the original filings.
- The app uses local files and SQLite without authentication. It is intended for a trusted personal computer. Do not deploy it as a shared service.

## Project guide

| Guide | Contents |
|---|---|
| [Architecture](ARCHITECTURE.md) | System diagram, ER diagram and data boundaries |
| [Implementation](IMPLEMENTATION.md) | Code map, inference settings, formulas and limitations |
| [Dataset](DATASET.md) | Report links, provenance, checksums, scope and reproducibility |
| [API](API.md) | Request and response contracts with examples |
| [Testing](TESTING.md) | Automated tests, evaluation results and reproduction steps |
| [Evaluation Report](evaluation/RESULTS.md) | Paired Variant A vs Variant B benchmark results and error analysis |
| [Demo Guide](DEMO.md) | Three-to-five-minute professor demonstration script and talking points |
| [Evaluation questions](evaluation/questions.psv) | Sixty cases with prior turns and expected answers |

For frontend development, run the API using `.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000`. In a second terminal run `npm run dev` inside `frontend`. Vite proxies /api to the local server. Rerun `npm run build` after UI changes to update the production app.
