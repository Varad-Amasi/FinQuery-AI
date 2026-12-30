CREATE TABLE reports (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, company TEXT, checksum TEXT UNIQUE,
 url TEXT, status TEXT NOT NULL, progress INTEGER DEFAULT 0, error TEXT,
 pages INTEGER DEFAULT 0, metadata TEXT DEFAULT '{}', created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE pages (
 report TEXT REFERENCES reports ON DELETE CASCADE, page INTEGER, label TEXT, section TEXT,
 body TEXT, tables_json TEXT, PRIMARY KEY (report,page)
);
CREATE TABLE chunks (
 id INTEGER PRIMARY KEY AUTOINCREMENT, report TEXT, page INTEGER, body TEXT NOT NULL,
 FOREIGN KEY (report,page) REFERENCES pages ON DELETE CASCADE
);
CREATE VIRTUAL TABLE search USING fts5(body, tokenize='porter unicode61');
CREATE TRIGGER add_chunk AFTER INSERT ON chunks BEGIN
 INSERT INTO search(rowid,body) VALUES(new.id,new.body);
END;
CREATE TRIGGER remove_chunk AFTER DELETE ON chunks BEGIN
 DELETE FROM search WHERE rowid=old.id;
END;
CREATE TABLE embeddings (
 chunk INTEGER PRIMARY KEY REFERENCES chunks ON DELETE CASCADE, model TEXT, vector BLOB
);
CREATE TABLE facts (
 id INTEGER PRIMARY KEY AUTOINCREMENT, report TEXT, page INTEGER, company TEXT,
 year INTEGER, scope TEXT, metric TEXT, value TEXT, original TEXT, unit TEXT, currency TEXT,
 section TEXT, excerpt TEXT, box TEXT, status TEXT, reviewed TEXT, reviewer TEXT,
 FOREIGN KEY (report,page) REFERENCES pages ON DELETE CASCADE
);
CREATE UNIQUE INDEX reviewed_cell ON facts(report,company,year,scope,metric) WHERE status='verified';
CREATE TABLE threads (
 id TEXT PRIMARY KEY, title TEXT, saved INTEGER DEFAULT 0,
 report TEXT REFERENCES reports ON DELETE SET NULL, context TEXT DEFAULT '{}', updated REAL
);
CREATE TABLE messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT, thread TEXT REFERENCES threads ON DELETE CASCADE,
 role TEXT, body TEXT, payload TEXT, request TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(thread,role,request)
);
CREATE TABLE citations (
 message INTEGER REFERENCES messages ON DELETE CASCADE,
 report TEXT REFERENCES reports ON DELETE SET NULL, page INTEGER,
 fact INTEGER REFERENCES facts ON DELETE SET NULL, chunk INTEGER REFERENCES chunks ON DELETE SET NULL
);
CREATE TABLE calculations (
 message INTEGER REFERENCES messages ON DELETE CASCADE, details TEXT
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
