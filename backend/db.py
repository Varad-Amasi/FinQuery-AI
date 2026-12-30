import os
from contextlib import contextmanager
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, event

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
HOME = ROOT / os.getenv("FINQUERY_HOME", ".local/data")
HOME.mkdir(exist_ok=True, parents=True)
engine = create_engine(f"sqlite:///{HOME / 'finance.sqlite'}", connect_args={"timeout": 30})


@event.listens_for(engine, "connect")
def configure(conn, _):
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA journal_mode=WAL")


@contextmanager
def db():
    with engine.begin() as connection:
        yield connection.exec_driver_sql


def rows(q, sql, params=()):
    return [dict(row) for row in q(sql, params).mappings()]


def one(q, sql, params=()):
    return next(iter(rows(q, sql, params)), None)


def init():
    with db() as q:
        q("CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)")
        for path in sorted((ROOT / "backend/migrations").glob("*.sql")):
            if not one(q, "SELECT name FROM migrations WHERE name=?", (path.name,)):
                with engine.connect() as c:
                    c.connection.driver_connection.executescript(
                        "BEGIN;\n" + path.read_text() + "\nCOMMIT;"
                    )
                q("INSERT INTO migrations VALUES(?)", (path.name,))
        q(
            "UPDATE reports SET status='error',error='Import interrupted. Remove and retry.' WHERE status='processing'"
        )


if __name__ == "__main__":
    init()
