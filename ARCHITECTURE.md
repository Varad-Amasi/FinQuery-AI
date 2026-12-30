# FinQuery AI architecture

The application serves one local Windows user. A single FastAPI process serves the Vite build and JSON endpoints on 127.0.0.1. The browser never receives a filesystem path or model credential.

## System

```mermaid
flowchart LR
  subgraph Browser
    Chat[React chat]
    Plot[Recharts]
    Viewer[PDF.js]
    Chat --> Plot
    Chat --> Viewer
  end
  Chat <-->|HTTP + NDJSON| API[FastAPI]
  Viewer -->|PDF range request| API
  API --> Routing[Resolve company, year, scope and metric]
  Routing --> Glossary[Reviewed glossary]
  Routing --> Facts[Verified fact query]
  Facts --> Math[Python Decimal]
  Routing --> Search[Filtered keyword and vector retrieval]
  Search --> RRF[Rank fusion and deduplication]
  RRF --> Qwen[Ollama on loopback]
  Qwen --> Gates[Check cited IDs, overlap and numeric claims]
  Gates --> API
  Math --> API
  API --> History[Threads, messages and citations]
  API --> Ingest[Validate and extract local PDF]
  Ingest --> Review[Review candidate rows]
  Ingest --> Index[MiniLM on CPU]
  Index --> DB[(SQLite, FTS5, embeddings)]
  Review --> DB
  History --> DB
  DB --> Search
  DB --> Facts
```

## Storage

```mermaid
erDiagram
  REPORTS ||--o{ PAGES : contains
  PAGES ||--o{ FACTS : supports
  PAGES ||--o{ CHUNKS : contains
  CHUNKS ||--o| EMBEDDINGS : has
  CHUNKS ||--|| SEARCH : indexes
  REPORTS o|--o{ THREADS : selected
  THREADS ||--o{ MESSAGES : records
  MESSAGES ||--o{ CITATIONS : uses
  MESSAGES o|--o{ CALCULATIONS : explains
  REPORTS o|--o{ CITATIONS : identifies
  FACTS o|--o{ CITATIONS : verifies
  CHUNKS o|--o{ CITATIONS : grounds
  REPORTS {
    text id PK
    text checksum UK
    text company
    text status
    text url
  }
  PAGES {
    text report PK,FK
    int page PK
    text label
    text body
    text tables_json
  }
  FACTS {
    int id PK
    text report FK
    int page FK
    text company
    int year
    text scope
    text metric
    text value
    text unit
    text status
    text box
  }
  CHUNKS {
    int id PK
    text report FK
    int page FK
    text body
  }
  EMBEDDINGS {
    int chunk PK,FK
    text model
    blob vector
  }
  THREADS {
    text id PK
    text report FK
    text context
    int saved
  }
  MESSAGES {
    int id PK
    text thread FK
    text request
    text role
    text payload
  }
  CITATIONS {
    int message FK
    text report FK
    int fact FK
    int chunk FK
  }
  SETTINGS {
    text key PK
    text value
  }
  MIGRATIONS {
    text name PK
  }
```

The [migration](backend/migrations/001_core.sql) defines the full schema. SQLAlchemy opens SQLite transactions with foreign keys and WAL enabled. The driver executes bound SQL. A partial unique index permits only one approved value per company, report, period, scope and metric. Triggers keep FTS5 row IDs synchronised with passage IDs.

## Answer routes

- **Definitions** use a 60-entry English glossary and illustrative examples.
- **Financial questions** resolve explicit constraints before inheriting the thread’s subject. The query requires approved rows for each operand. The calculator pairs adjacent years for growth, and a single period for margin. Each cell has its own citation.
- **Document explanations** use the selected report, or a named public issuer. MiniLM embeds passages locally. FTS5 supplies exact token matches. Reciprocal rank fusion adds `1/(60+rank)` over up to ten results from each source. The four highest eligible passages are supplied as untrusted evidence. Instructions and generated text are screened. The model must select supplied evidence IDs, avoid digits and stay close to the excerpts. Validation is heuristic and does not prove entailment.
- **Chat delivery** sends status while an answer is prepared. For model responses, Ollama streams internally and the server buffers the candidate for validation. Only then does the server send answer fragments, citations and a final structured message to the browser. Cancellation marks the response incomplete.

## Local storage and privacy

The default workspace is `.local/data`. Each PDF uses a generated ID or a fixed public issuer ID. SQLite also contains extracted text and chat content in plaintext. Protect the Windows account and disk. The local service has no sign-in, tenancy or public hosting controls. Never bind it to a LAN interface. Deleting a report removes the PDF, its pages, chunks, facts and vectors and invalidates dependent answers. The application does not securely erase backups or SQLite free pages.
