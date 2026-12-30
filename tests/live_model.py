"""Live test for an installed Qwen model. Run with python -m tests.live_model."""

import json
import os
import tempfile
import time
from pathlib import Path

from fastapi.testclient import TestClient


def main():
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as target:
        os.environ["FINQUERY_HOME"] = target
        from backend.main import app
        from backend.retrieval import MODEL, available
        from backend.db import engine

        assert available(), "Run setup.ps1 to prepare Ollama and Qwen first"
        fixture = Path(__file__).resolve().parents[1] / "data/fixtures/orchard.pdf"
        with TestClient(app) as client:
            upload = client.post(
                "/api/reports",
                files={"file": (fixture.name, fixture.read_bytes(), "application/pdf")},
            )
            upload.raise_for_status()
            rid = upload.json()["id"]
            assert client.get("/api/reports/" + rid).json()["status"] == "ready"
            tid = client.post("/api/threads", json={"report": rid}).json()["id"]
            start = time.perf_counter()
            query = "How did Orchard Foods reduce spoilage?"
            res = client.post(
                "/api/chat", json={"question": query, "thread_id": tid, "report_ids": [rid]}
            )
            res.raise_for_status()
            duration = time.perf_counter() - start
            result = json.loads(res.text.splitlines()[-1])["message"]
            print("Live answer:", result["body"])
            assert result["kind"] == "rag" and result["model"] == MODEL
            assert "refrigerat" in result["body"].lower()
            assert any(s["page"] == 1 and s["report"] == rid for s in result["sources"])
            assert all(s["report"] == rid for s in result["sources"])
            print(f"Live RAG test passed in {duration:.2f}s with {MODEL}")
        engine.dispose()


if __name__ == "__main__":
    main()
