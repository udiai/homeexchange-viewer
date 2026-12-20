#!/usr/bin/env python3
"""Local server for the HomeExchange viewer.

Serves the static app from public/ and the gitignored Atlas backup from data/.
Personal JSON never needs to live in the public asset folder.
"""

from __future__ import annotations

import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / "public"
DATA = ROOT / "data"
ALLOWED_DATA = {
    "exchange-atlas-live-backup.json",
    "sample-exchange-atlas.json",
}


class ViewerHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC), **kwargs)

    def translate_path(self, path: str) -> str:
        parsed = urlparse(path)
        clean = unquote(parsed.path)
        if clean.startswith("/local-data/"):
            name = Path(clean).name
            candidate = (DATA / name).resolve()
            if name in ALLOWED_DATA and candidate.is_file() and candidate.parent == DATA.resolve():
                return str(candidate)
            return str(PUBLIC / "__missing_local_data__")
        return super().translate_path(path)

    def log_message(self, format: str, *args) -> None:
        print("[%s] %s" % (self.log_date_time_string(), format % args))


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the HomeExchange viewer locally.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8501)
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), ViewerHandler)
    print(f"HomeExchange viewer: http://{args.host}:{args.port}")
    print("Place the real backup at data/exchange-atlas-live-backup.json")
    server.serve_forever()


if __name__ == "__main__":
    main()
