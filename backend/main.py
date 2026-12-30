import asyncio
import json
import logging
import os
import re
import threading
import time
import uuid
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import BackgroundTasks, FastAPI, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.exc import IntegrityError
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .answers import answer, lookup, resolve
from .db import HOME, ROOT, db, init, one, rows
from .documents import METRICS, digest, ingest
from .finance import RULES, calculate, dec
from .retrieval import MODEL, PATH, available

LIMIT = int(os.getenv("MAX_PDF_MB", "25"))


@asynccontextmanager
async def lifespan(app):
    init()
    yield


app = FastAPI(title="FinQuery AI", lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])


@app.middleware("http")
async def local_only(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin and not re.fullmatch(r"http://(localhost|127\.0\.0\.1)(:\d+)?", origin):
        return JSONResponse({"detail": "Local access only"}, 403)
    return await call_next(request)


@app.exception_handler(IntegrityError)
async def conflicts(_, exc):
    return JSONResponse(
        {"detail": "Duplicate entry. Check the existing report, request or verified value."}, 409
    )


def require(row):
    if not row:
        raise HTTPException(404, "Record unavailable")
    return row


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Thread(Strict):
    title: str | None = Field(None, min_length=1, max_length=100, pattern=r"\S")
    saved: bool | None = None
    report: str | None = None


class Chat(Strict):
    thread_id: str
    question: str = Field(min_length=1, max_length=2000, pattern=r"\S")
    request_id: str = Field(default_factory=lambda: uuid.uuid4().hex, max_length=80)
    report_ids: list[str] = Field(default_factory=list, max_length=1)
    regenerate: bool = False


class Calculation(Strict):
    name: str
    inputs: dict[str, str | float]
    scale: str = "rupees"
    periods: list[int] | None = None
    currency: str = "INR"
    units: dict[str, str] | None = None
    scopes: list[str] | None = None


class Review(Strict):
    company: str = Field(min_length=1, max_length=70, pattern=r"^[\w .&()-]+$")
    scope: Literal["consolidated", "standalone"]
    year: int = Field(ge=1900, le=2100)
    metric: str
    value: str
    unit: Literal["rupees", "lakh", "million", "crore", "billion"]
    status: Literal["verified", "rejected"]


class Settings(Strict):
    theme: Literal["light", "dark", "system"] = "system"
    use_model: bool = True


@app.get("/api/health")
def health():
    return {"status": "ok", "max_mb": LIMIT}


@app.get("/api/models")
def models():
    return {
        "model": MODEL,
        "available": available(),
        "embeddings": (PATH / "model.safetensors").exists(),
    }


@app.get("/api/settings")
def settings():
    with db() as q:
        row = one(q, "SELECT value FROM settings WHERE key='preferences'")
        return json.loads(row["value"]) if row else Settings().model_dump()


@app.put("/api/settings")
def preferences(data: Settings):
    with db() as q:
        q("INSERT OR REPLACE INTO settings VALUES('preferences',?)", (data.model_dump_json(),))
    return data


@app.get("/api/threads")
def threads(search: str = ""):
    escaped = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    pattern = "%" + escaped + "%"
    with db() as q:
        return rows(
            q,
            """SELECT id,title,updated,saved,report FROM threads WHERE title LIKE ? ESCAPE '\\'
        OR EXISTS(SELECT 1 FROM messages m WHERE m.thread=threads.id AND m.body LIKE ? ESCAPE '\\') ORDER BY updated DESC""",
            (pattern, pattern),
        )


@app.post("/api/threads", status_code=201)
def create_thread(data: Thread):
    tid = uuid.uuid4().hex
    with db() as q:
        q(
            "INSERT INTO threads(id,title,updated,report,saved) VALUES(?,?,?,?,?)",
            (tid, data.title or "New chat", time.time(), data.report, bool(data.saved)),
        )
    return {"id": tid}


def message(row):
    return dict(json.loads(row["payload"]), role=row["role"], body=row["body"], id=row["id"])


@app.get("/api/threads/{tid}")
def thread(tid: str):
    with db() as q:
        result = require(one(q, "SELECT * FROM threads WHERE id=?", (tid,)))
        result["context"] = json.loads(result["context"])
        result["messages"] = [
            message(m) for m in rows(q, "SELECT * FROM messages WHERE thread=? ORDER BY id", (tid,))
        ]
        return result


@app.get("/api/threads/{tid}/messages")
def messages(tid: str):
    return thread(tid)["messages"]


@app.patch("/api/threads/{tid}")
def update_thread(tid: str, data: Thread):
    with db() as q:
        for key, v in data.model_dump(exclude_unset=True).items():
            if key != "report" and v is None:
                raise HTTPException(422, "Value is required")
            if key == "report":
                q("UPDATE threads SET context='{}' WHERE id=?", (tid,))
            q(f"UPDATE threads SET {key}=? WHERE id=?", (v, tid))
    return thread(tid)


@app.delete("/api/threads/{tid}")
def delete_thread(tid: str):
    with db() as q:
        q("DELETE FROM threads WHERE id=?", (tid,))
    return {"deleted": tid}


def _stage(row: dict) -> str:
    if row["status"] == "ready":
        return "Ready to chat"
    if row["status"] == "error":
        return "Processing failed"
    p = int(row.get("progress") or 0)
    if p < 20:
        return "Extracting content"
    if p < 80:
        return "Extracting content & tables"
    return "Indexing document"


@app.get("/api/reports")
def reports():
    with db() as q:
        data = rows(
            q,
            """SELECT r.*, (SELECT COUNT(*) FROM facts f WHERE f.report=r.id AND f.status='verified') verified,
            (SELECT COUNT(*) FROM facts f WHERE f.report=r.id AND f.status='pending') extracted
          FROM reports r ORDER BY created DESC""",
        )
        for d in data:
            d["stage"] = _stage(d)
        return data


@app.post("/api/reports", status_code=202)
def upload(
    file: UploadFile,
    background: BackgroundTasks,
    company: str = Query("", max_length=70, pattern=r"^[\w .&()-]*$"),
):
    rid = uuid.uuid4().hex
    name = (file.filename or "").split("/")[-1].split("\\")[-1]
    magic = file.file.read(5)
    if not name.lower().endswith(".pdf") or magic != b"%PDF-":
        raise HTTPException(422, "Choose a valid PDF with selectable text.")
    max_bytes = LIMIT * 1024 * 1024
    if file.size and file.size > max_bytes:
        raise HTTPException(413, f"PDFs must be under {LIMIT} MB.")
    path = HOME / f"{rid}.pdf"
    try:
        written = len(magic)
        with path.open("wb") as out:
            out.write(magic)
            while chunk := file.file.read(1024 * 1024):
                written += len(chunk)
                if written > max_bytes:
                    raise HTTPException(413, f"PDFs must be under {LIMIT} MB.")
                out.write(chunk)
        with db() as q:
            checksum = digest(path)
            if one(q, "SELECT id FROM reports WHERE checksum=?", (checksum,)):
                raise HTTPException(
                    409, "Already uploaded. Choose the existing report in Financial documents."
                )
            q(
                "INSERT INTO reports(id,name,company,checksum,status) VALUES(?,?,?,?,'processing')",
                (rid, name[:160], company.strip() or None, checksum),
            )
    except Exception:
        path.unlink(missing_ok=True)
        raise
    background.add_task(ingest, rid)
    return {"id": rid, "status": "processing"}


@app.get("/api/reports/{rid}")
def report(rid: str):
    with db() as q:
        row = require(one(q, "SELECT * FROM reports WHERE id=?", (rid,)))
        row["periods"] = [
            r["year"]
            for r in rows(
                q, "SELECT DISTINCT year FROM facts WHERE report=? AND status='verified'", (rid,)
            )
        ]
        row["stage"] = _stage(row)
        return row


@app.get("/api/reports/{rid}/pdf")
def pdf(rid: str):
    report(rid)
    path = HOME / f"{rid}.pdf"
    if not path.is_file():
        raise HTTPException(404, "Local PDF is unavailable")
    return FileResponse(path, media_type="application/pdf")


@app.get("/api/reports/{rid}/pages/{page}")
def page(rid: str, page: int):
    with db() as q:
        result = require(one(q, "SELECT * FROM pages WHERE report=? AND page=?", (rid, page)))
        result["facts"] = rows(q, "SELECT * FROM facts WHERE report=? AND page=?", (rid, page))
        return result


def invalidate(q, rid, reason):
    affected = rows(
        q,
        "SELECT DISTINCT m.id,m.thread FROM messages m JOIN citations c ON c.message=m.id WHERE c.report=?",
        (rid,),
    )
    for row in affected:
        q("UPDATE messages SET payload='{}',body=? WHERE id=?", (reason, row["id"]))
        q("DELETE FROM calculations WHERE message=?", (row["id"],))
    for tid in {row["thread"] for row in affected}:
        q("UPDATE threads SET context='{}' WHERE id=?", (tid,))
    q("UPDATE threads SET context='{}' WHERE report=?", (rid,))


@app.delete("/api/reports/{rid}")
def delete_report(rid: str):
    with db() as q:
        row = require(one(q, "SELECT * FROM reports WHERE id=?", (rid,)))
        if row["status"] == "processing":
            raise HTTPException(409, "Wait for processing to finish.")
        invalidate(q, rid, "Source removed. This answer is no longer available.")
        q("DELETE FROM reports WHERE id=?", (rid,))
    (HOME / f"{rid}.pdf").unlink(missing_ok=True)
    return {"deleted": rid}


@app.get("/api/facts")
@app.get("/api/reports/{rid}/facts")
def facts(rid: str | None = None):
    with db() as q:
        return rows(
            q,
            """SELECT f.*,r.url FROM facts f JOIN reports r ON r.id=f.report
          WHERE (? IS NULL OR report=?) ORDER BY page,f.id""",
            (rid, rid),
        )


@app.patch("/api/facts/{fid}")
def review(fid: int, data: Review):
    if data.metric not in METRICS:
        raise HTTPException(422, "Unknown financial metric")
    try:
        value = str(dec(data.value))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    with db() as q:
        row = require(
            one(q, "SELECT r.* FROM reports r JOIN facts f ON r.id=f.report WHERE f.id=?", (fid,))
        )
        if row["url"]:
            raise HTTPException(403, "Bundled data must be edited in the reviewed CSV.")
        has_verified = one(
            q, "SELECT 1 FROM facts WHERE report=? AND status='verified' LIMIT 1", (row["id"],)
        )
        if has_verified and row["company"] and data.company != row["company"]:
            raise HTTPException(422, "Use the same company for all values in this document.")
        invalidate(q, row["id"], "Source data changed. Regenerate to use reviewed values.")
        q("UPDATE reports SET company=? WHERE id=?", (data.company, row["id"]))
        q(
            """UPDATE facts SET company=?,year=?,scope=?,metric=?,value=?,unit=?,status=?,reviewer='Local user',
           reviewed=CURRENT_TIMESTAMP WHERE id=?""",
            (data.company, data.year, data.scope, data.metric, value, data.unit, data.status, fid),
        )
        return one(q, "SELECT * FROM facts WHERE id=?", (fid,))


@app.get("/api/calculations")
def formulas():
    return {k: dict(fields=v[0], formula=v[1]) for k, v in RULES.items()}


@app.post("/api/calculations")
def calculator(data: Calculation):
    try:
        result = calculate(**data.model_dump())
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    with db() as q:
        q("INSERT INTO calculations(details) VALUES(?)", (json.dumps(result),))
    return result


@app.get("/api/comparison")
def comparison(
    metric: str = "revenue",
    year: int = 2025,
    scope: Literal["standalone", "consolidated"] = "consolidated",
):
    if metric not in {*METRICS, *RULES}:
        raise HTTPException(422, "Unknown metric")
    return lookup(resolve(f"compare infosys and tcs {metric} fy{year} {scope}", {}))


def store_answer(data, result, rid):
    tid = data.thread_id
    with db() as q:
        if not one(q, "SELECT id FROM threads WHERE id=?", (tid,)):
            return
        args = (
            tid,
            "assistant",
            result["body"],
            json.dumps({k: v for k, v in result.items() if k != "body"}),
            data.request_id,
        )
        inserted = q(
            "INSERT OR IGNORE INTO messages(thread,role,body,payload,request) VALUES(?,?,?,?,?)",
            args,
        )
        if not inserted.rowcount:
            return
        mid = inserted.lastrowid
        for s in result.get("sources", []):
            q(
                "INSERT INTO citations VALUES(?,?,?,?,?)",
                (mid, s["report"], s["page"], s.get("fact"), s.get("chunk")),
            )
        for c in result.get("calculations", []):
            q("INSERT INTO calculations VALUES(?,?)", (mid, json.dumps(c)))
        q(
            "UPDATE threads SET context=?,updated=?,report=? WHERE id=?",
            (json.dumps(result["context"]), time.time(), rid, tid),
        )


def event(kind, **values):
    return json.dumps(dict(type=kind, **values), ensure_ascii=False) + "\n"


active_requests = {}
STOPPED = "Generation stopped. Response incomplete."


@app.post("/api/threads/{tid}/cancel/{request_id}")
def cancel(tid: str, request_id: str):
    active = active_requests.get((tid, request_id))
    if active:
        stop, data, ctx, rid = active
        stop.set()
        store_answer(data, {"body": STOPPED, "context": ctx}, rid)
    # The browser may be rendering fragments after the server's final commit.
    with db() as q:
        last = one(q, "SELECT * FROM messages WHERE thread=? ORDER BY id DESC LIMIT 1", (tid,))
        if (
            last
            and last["request"] == request_id
            and last["role"] == "assistant"
            and last["body"] != STOPPED
        ):
            prev = one(
                q,
                "SELECT payload FROM messages WHERE thread=? AND role='assistant' AND id<? ORDER BY id DESC LIMIT 1",
                (tid, last["id"]),
            )
            ctx = json.loads(prev["payload"]).get("context", {}) if prev else {}
            q("DELETE FROM citations WHERE message=?", (last["id"],))
            q("DELETE FROM calculations WHERE message=?", (last["id"],))
            q(
                "UPDATE messages SET body=?,payload=? WHERE id=?",
                (STOPPED, json.dumps({"context": ctx}), last["id"]),
            )
            q("UPDATE threads SET context=? WHERE id=?", (json.dumps(ctx), tid))
    return {"stopped": bool(active)}


@app.post("/api/chat")
def chat(data: Chat):
    tid = data.thread_id
    with db() as q:
        t = require(one(q, "SELECT * FROM threads WHERE id=?", (tid,)))
        rid = next(iter(data.report_ids), None)
        if rid:
            require(one(q, "SELECT id FROM reports WHERE id=? AND status='ready'", (rid,)))
        ctx = json.loads(t["context"]) if t["report"] == rid else {}
        prior = one(
            q,
            "SELECT * FROM messages WHERE thread=? AND request=? AND role='assistant'",
            (tid, data.request_id),
        )
        if not prior:
            last = one(q, "SELECT * FROM messages WHERE thread=? ORDER BY id DESC LIMIT 1", (tid,))
            if data.regenerate and last and last["role"] == "assistant":
                user = one(
                    q,
                    "SELECT * FROM messages WHERE thread=? AND role='user' ORDER BY id DESC LIMIT 1",
                    (tid,),
                )
                if not user or user["body"] != data.question:
                    raise HTTPException(409, "Only the latest answer can be retried.")
                q("DELETE FROM messages WHERE id=?", (last["id"],))
                prev = one(
                    q,
                    "SELECT payload FROM messages WHERE thread=? AND role='assistant' ORDER BY id DESC LIMIT 1",
                    (tid,),
                )
                ctx = (
                    json.loads(prev["payload"]).get("context", {})
                    if prev and t["report"] == rid
                    else {}
                )
            else:
                q(
                    "INSERT INTO messages(thread,role,body,payload,request) VALUES(?,'user',?,'{}',?)",
                    (tid, data.question, data.request_id),
                )
            q(
                """UPDATE threads SET title=CASE WHEN title='New chat' THEN ? ELSE title END,report=?,updated=? WHERE id=?""",
                (data.question[:60], rid, time.time(), tid),
            )
    use_model = settings()["use_model"]
    stop = threading.Event()
    key = (tid, data.request_id)
    if not prior:
        active_requests[key] = (stop, data, ctx, rid)

    async def stream():
        saved = bool(prior)
        try:
            yield event("status", text="Checking sources…")
            if prior:
                result = message(prior)
            else:
                task = asyncio.create_task(
                    asyncio.to_thread(answer, data.question, ctx, rid, stop, use_model)
                )
                while not task.done():
                    if stop.is_set():
                        return
                    await asyncio.wait([task], timeout=2)
                    if not task.done():
                        yield event("status", text="Reading evidence…")
                result = task.result()
            for fragment in re.findall(r"\S+\s*|\s+", result["body"]):
                if stop.is_set():
                    return
                yield event("answer", text=fragment)
                await asyncio.sleep(0.012)
            if not saved:
                store_answer(data, result, rid)
                saved = True
            yield event("sources", sources=result.get("sources", []))
            yield event("done", message=result)
        except Exception:
            logging.exception("Answer failed")
            yield event("error", text="Unable to complete this response. Please retry.")
        finally:
            stop.set()
            if not prior:
                active_requests.pop(key, None)
            if not saved:
                store_answer(data, {"body": STOPPED, "context": ctx}, rid)

    return StreamingResponse(
        stream(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


if (ROOT / "frontend/dist").exists():
    app.mount("/", StaticFiles(directory=ROOT / "frontend/dist", html=True), name="frontend")
