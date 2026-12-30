# FinQuery API

Use the base URL `http://127.0.0.1:8000/api`. The server also exposes [interactive OpenAPI documentation](http://127.0.0.1:8000/docs) and [the schema](http://127.0.0.1:8000/openapi.json). Use one local instance. All requests except PDF uploads use JSON.

| Method and path | Purpose |
|---|---|
| GET /health | Process health and maximum PDF size in MB |
| GET /models | Local Ollama tag, reachability and embedding file status |
| GET, PUT /settings | Read or set theme (light, dark, system) and use_model |
| GET /threads?search=term | List recent conversations, searching titles and messages |
| POST /threads | Create with an optional title and report ID |
| GET, PATCH, DELETE /threads/{id} | Restore, rename, bookmark, change report or delete |
| GET /threads/{id}/messages | Restore message bodies, calculations, citations and chart points |
| POST /chat | Submit a question and receive newline-delimited JSON |
| POST /threads/{id}/cancel/{request_id} | Cancel the active answer or mark the latest matching answer incomplete |
| GET, POST /reports | List metadata or upload a multipart field named file |
| GET, DELETE /reports/{id} | Poll status or remove the document and its index |
| GET /reports/{id}/pdf | Stream the original PDF with range support |
| GET /reports/{id}/pages/{page} | Read extracted text, table grids and associated facts for a one-based page |
| GET /facts | Inspect all fact rows and review decisions |
| GET /reports/{id}/facts | Inspect one report’s facts |
| PATCH /facts/{id} | Verify, correct or reject an uploaded annual INR value |
| GET /calculations | List formulas, operation names and ordered inputs |
| POST /calculations | Compute and save an audit record. Prefer decimal strings. |
| GET /comparison?metric=revenue&year=2025&scope=consolidated | Compare both issuers using matching basis and period |

## Chat

```powershell
$api = 'http://127.0.0.1:8000/api'
$thread = Invoke-RestMethod "$api/threads" -Method Post -ContentType application/json -Body '{}'
$body = @{
    thread_id = $thread.id
    request_id = [guid]::NewGuid().ToString()
    question = 'How much did Infosys consolidated revenue grow in FY25?'
    report_ids = @('infosys')
} | ConvertTo-Json
Invoke-RestMethod "$api/chat" -Method Post -ContentType application/json -Body $body
```

Pass zero or one selected report IDs. For comparisons, omit the report filter or select a public issuer. A request ID identifies one answer per thread. A completed duplicate replays the answer. Set `regenerate` to true and supply a fresh request ID and the latest question to replace its answer.

Each line contains a type. A status event has text, an answer event appends text, a sources event groups references, and done returns the complete structured message. An error event reports a stream failure. Abort the fetch to stop. The server stores the interruption when the client disconnects.

## Financial calculation

```json
{
  "name": "net profit margin",
  "inputs": {"profit": "50", "revenue": "1"},
  "currency": "INR",
  "scale": "rupees",
  "units": {"profit": "lakh", "revenue": "crore"},
  "periods": [2025, 2025],
  "scopes": ["consolidated", "consolidated"]
}
```

The optional units map converts individual monetary inputs to a shared scale. Supported scales are rupees, lakh and crore. The example returns 50.00%. Use one annual percentage rate for time-value formulas. A standalone calculator result has no company citation.

## Upload and review

```powershell
curl.exe -F "file=@data/fixtures/orchard.pdf" http://127.0.0.1:8000/api/reports
```

The response is HTTP 202. Poll the returned ID for processing, ready or error. Review the candidate on page 2 and send this body to the matching fact ID only after checking the source.

```json
{"company":"Orchard Foods","year":2025,"scope":"consolidated","metric":"revenue","value":"120","unit":"crore","status":"verified"}
```

A missing record returns 404. A duplicate upload or review conflict returns 409. Oversize files return 413. Malformed requests and invalid financial inputs return 422. Extraction failures after acceptance appear in the report’s error field.
