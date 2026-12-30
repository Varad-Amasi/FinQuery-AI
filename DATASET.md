# Dataset and provenance

## Annual reports

The corpus contains two issuer-produced Integrated Annual Reports for the year ended 31 March 2025. Their comparative columns cover the year ended 31 March 2024. All 78 reviewed cells are annual INR crore values. The primary investor links were inaccessible to the automated downloader during preparation (HTTP 403), so the importer uses the same issuers’ public exchange filings.

| Issuer | Investor copy | Exact download used | PDF pages | Reviewed cells |
|---|---|---|---:|---:|
| Infosys | [Investor relations](https://www.infosys.com/investors/reports-filings/annual-report/annual/documents/infosys-ar-25.pdf) | [MSEI filing](https://www.msei.in/SX-Content/Listing/Annual-Reports/2025/INFY-2025.pdf) | 370 | 40 |
| TCS | [Investor relations](https://www.tcs.com/content/dam/tcs/investor-relations/financial-statements/2024-25/ar/annual-report-2024-2025.pdf) | [BSE filing](https://www.bseindia.com/xml-data/corpfiling/AttachHis/bb9f9e0a-e4ce-4a4e-997e-0b5de8c2bec0.pdf) | 337 | 38 |

Use [filings.json](data/filings.json) for checksums, retrieval dates, versions and period end dates. [reports.json](data/reports.json) records issuer URLs. The PDF page is the one-based index in the **exchange copy**, including its cover. A printed page label can differ substantially. Source PDFs, database files, model weights and extracted text stay outside Git.

## Auditing a value

[reviewed.csv](data/reviewed.csv) contains pairs of values in FY2025, FY2024 order. Each row gives the issuer, accounting scope, PDF page, printed page and metric. Review was performed against the original statement tables. The importer verifies the document digest and matches both the original cell and the row label, including cases where the same number appears twice. It records the original comma grouping, excerpt, page and normalised bounding rectangle.

| Report section | PDF index | Printed page | Scope |
|---|---:|---:|---|
| Infosys Board’s report | 31 | 58 | Separate standalone and consolidated columns |
| Infosys balance sheet | 195–196 | 222–223 | Standalone |
| Infosys balance sheet | 275–276 | 302–303 | Consolidated |
| TCS balance sheet and profit and loss | 181–182 | 178–179 | Consolidated |
| TCS balance sheet and profit and loss | 253–254 | 250–251 | Standalone |

Revenue means revenue from operations. Net profit uses total profit after tax, including non-controlling interests for consolidated statements. Profit attributable to owners is a separate metric. The TCS standalone owners-only row is absent. Liabilities are the sum of current and non-current liabilities. The application never treats total equity and liabilities as liabilities alone.

## Reproduction

Run from the repository root after installing locked dependencies.

```powershell
.\.venv\Scripts\python.exe -m backend.prepare
.\.venv\Scripts\python.exe -m backend.prepare --reindex
```

The first command downloads missing model files, checks both PDFs and imports missing reports. The second rebuilds vectors. Both use the [MiniLM snapshot](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/tree/1110a243fdf4706b3f48f1d95db1a4f5529b4d41). If a filing endpoint is unavailable, place the linked exchange editions in a folder as `Infosys.pdf` and `TCS.pdf`, then pass `-SourceFolder C:\Reports` to setup. Different copies will fail the checksum. For an amended CSV use a fresh FINQUERY_HOME or remove the affected public report through the UI and rerun preparation. Removing a report invalidates previous answers.

## Glossary and uploads

[glossary.psv](data/glossary.psv) contains original definitions, aliases and fictional examples. [Reference links](data/references.json) point to the [SEC](https://www.sec.gov/about/reports-publications/beginners-guide-financial-statements), [OpenStax](https://openstax.org/details/books/principles-finance), [Investor.gov](https://www.investor.gov/introduction-investing/investing-basics/glossary/index), [CFPB](https://www.consumerfinance.gov/consumer-tools/educator-tools/youth-financial-education/glossary/) and [AMFI](https://www.amfiindia.com/investor/become-mf-distributor?zoneName=sip). These are further-reading links, not verbatim quotations.

Uploads are text-only evidence until a user checks a candidate against the PDF. Annual INR values can be corrected or rejected under **Financial documents → Review values**. Check the header, year, scope, sign, currency and unit. Candidate parsing assumes simple rows with one or two year columns. Never approve a quarterly or foreign-currency number as an annual INR figure. Automatic OCR is outside this release.

The [Orchard Foods report](data/fixtures/orchard.pdf) and [blank page](data/fixtures/blank.pdf) are synthetic. Recreate them with `python tests/make_fixture.py` in the virtual environment.
