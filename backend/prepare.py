"""Reproduce the local dataset. Never publish the downloaded PDFs."""

import argparse
import shutil
from pathlib import Path

import httpx

from .db import HOME, db, init
from .documents import FILINGS, digest, import_filing
from .retrieval import PATH, embed_missing


def download(url, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".part")
    with httpx.stream("GET", url, follow_redirects=True, timeout=180) as r:
        r.raise_for_status()
        with tmp.open("wb") as f:
            for chunk in r.iter_bytes():
                f.write(chunk)
    tmp.replace(path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--source", type=Path, help="folder with Infosys.pdf and TCS.pdf (exchange editions)"
    )
    parser.add_argument("--reindex", action="store_true")
    args = parser.parse_args()
    init()
    for name in (
        "config.json",
        "modules.json",
        "sentence_bert_config.json",
        "config_sentence_transformers.json",
        "special_tokens_map.json",
        "tokenizer_config.json",
        "vocab.txt",
        "1_Pooling/config.json",
        "tokenizer.json",
        "model.safetensors",
    ):
        if not (PATH / name).exists():
            download(
                "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/1110a243fdf4706b3f48f1d95db1a4f5529b4d41/"
                + name,
                PATH / name,
            )
    for company, meta in FILINGS.items():
        print("Checking", company, flush=True)
        path = HOME / (company.lower() + ".pdf")
        if not path.exists() or digest(path) != meta["sha256"]:
            if args.source:
                src = args.source / (company + ".pdf")
                if digest(src) != meta["sha256"]:
                    raise ValueError("Incorrect report edition")
                shutil.copyfile(src, path)
            else:
                download(meta["url"], path)
        import_filing(company, path)
    if args.reindex:
        with db() as q:
            q("DELETE FROM embeddings")
    embed_missing()
    with db() as q:
        for table in ("reports", "facts", "chunks", "embeddings"):
            print(table, q("SELECT COUNT(*) FROM " + table).scalar())


if __name__ == "__main__":
    main()
