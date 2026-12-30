"""Smoke-test persistence across two separate server processes on a disposable database."""

import os
import subprocess
import sys
import time
from pathlib import Path

import httpx

root = Path(__file__).resolve().parents[1]
url = "http://127.0.0.1:8093/api"
env = {**os.environ, "FINQUERY_HOME": ".local/restart-check"}


def launch():
    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "backend.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8093",
        ],
        cwd=root,
        env=env,
    )
    for _ in range(100):
        if proc.poll() is not None:
            raise RuntimeError("QA process exited")
        try:
            httpx.get(url + "/health", timeout=0.4).raise_for_status()
            return proc
        except httpx.HTTPError:
            time.sleep(0.1)
    proc.terminate()
    raise RuntimeError("Startup timed out")


def main():
    proc = launch()
    try:
        tid = httpx.post(url + "/threads", json={}).json()["id"]
        data = {
            "thread_id": tid,
            "question": "Calculate compound interest on 10000 at 5% for 2 years",
        }
        httpx.post(url + "/chat", json=data).raise_for_status()
    finally:
        proc.terminate()
        proc.wait(timeout=15)
    proc = launch()
    try:
        msgs = httpx.get(url + "/threads/" + tid).json()["messages"]
        assert len(msgs) == 2
        assert "1,025.00" in msgs[1]["body"]
        assert msgs[1]["calculations"][0]["name"] == "compound interest"
        print("Restart check passed")
    finally:
        proc.terminate()
        proc.wait(timeout=15)


if __name__ == "__main__":
    main()
