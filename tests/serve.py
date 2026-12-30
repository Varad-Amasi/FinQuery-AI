"""Serve an isolated public-data-only QA workspace, including across restarts."""

import os
import shutil
import sys
from pathlib import Path

import uvicorn
from dotenv import load_dotenv

root = Path(__file__).resolve().parents[1]
os.chdir(root)
sys.path.insert(0, str(root))
load_dotenv()
source = root / os.environ.get("FINQUERY_HOME", ".local/data")
target = root / ".local/browser-test"
target.mkdir(exist_ok=True)
os.environ["FINQUERY_HOME"] = str(target)
from backend.db import db, init

init()
with db() as q:
    if "--restart" not in sys.argv:
        q("DELETE FROM threads")
        q("DELETE FROM settings")
        q("DELETE FROM reports WHERE url IS NULL")
    if q("SELECT COUNT(*) FROM reports WHERE url IS NOT NULL").scalar() != 2:
        q("DELETE FROM reports")
        q("ATTACH DATABASE ? AS corpus", (str(source / "finance.sqlite"),))
        q("INSERT INTO reports SELECT * FROM corpus.reports WHERE url IS NOT NULL")
        for table in ("pages", "chunks", "facts"):
            q(
                f"INSERT INTO {table} SELECT * FROM corpus.{table} WHERE report IN (SELECT id FROM reports)"
            )
        q(
            "INSERT INTO embeddings SELECT * FROM corpus.embeddings WHERE chunk IN (SELECT id FROM chunks)"
        )
for name in ("infosys", "tcs"):
    shutil.copyfile(source / (name + ".pdf"), target / (name + ".pdf"))
uvicorn.run("backend.main:app", host="127.0.0.1", port=8092, log_level="warning")
