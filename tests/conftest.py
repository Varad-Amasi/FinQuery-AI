import os
import sqlite3
import tempfile
from pathlib import Path

import pytest
from dotenv import load_dotenv
from fastapi.testclient import TestClient

root = Path(__file__).resolve().parents[1]
load_dotenv(root / ".env")
data = root / os.environ.get("FINQUERY_HOME", ".local/data")
sandbox = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["FINQUERY_HOME"] = sandbox.name

from backend.db import HOME, engine, init
from backend.main import app


@pytest.fixture(scope="session", autouse=True)
def isolate():
    # Only copy the public reports, never chats or private documents.
    assert (data / "finance.sqlite").exists(), "Run python -m backend.prepare first"
    init()
    with sqlite3.connect(HOME / "finance.sqlite") as con:
        con.execute("ATTACH DATABASE ? AS corpus", (str(data / "finance.sqlite"),))
        con.execute("INSERT INTO reports SELECT * FROM corpus.reports WHERE url IS NOT NULL")
        for table in ("pages", "chunks", "facts"):
            con.execute(
                f"INSERT INTO {table} SELECT * FROM corpus.{table} WHERE report IN (SELECT id FROM reports)"
            )
        con.execute(
            "INSERT INTO embeddings SELECT * FROM corpus.embeddings WHERE chunk IN (SELECT id FROM chunks)"
        )
    yield
    engine.dispose()
    sandbox.cleanup()


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c
