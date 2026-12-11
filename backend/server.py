import argparse
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from traffic import QUEUES, snapshot
from benchmark import SIZES, benchmark


def parse_changes(value):
    if not value:
        return ()
    parts = value.split(",")
    if len(parts) > 256:
        raise ValueError
    changes = []
    for part in parts:
        tick, mode = part.split(":", 1)
        tick = int(tick)
        if not 0 <= tick <= 86400 or mode not in QUEUES or (changes and tick <= changes[-1][0]):
            raise ValueError
        changes.append((tick, mode))
    return tuple(changes)


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == "/api/benchmark":
            return self.handle_benchmark(parse_qs(url.query))
        if url.path != "/api/traffic":
            return super().do_GET()

        query = parse_qs(url.query)
        mode = query.get("mode", ["heap"])[0]
        try:
            time = int(query.get("time", ["0"])[0])
            changes = parse_changes(query.get("changes", [""])[0])
            search = query.get("search", [""])[0].strip().upper()
            if search and (len(search) > 16 or not search.isascii() or not search.isalnum()):
                raise ValueError
            if mode not in QUEUES or not 0 <= time <= 86400:
                raise ValueError
        except ValueError:
            self.send_error(400, "Invalid strategy or time")
            return

        self.send_json(snapshot(time, mode, changes, search))

    def handle_benchmark(self, query):
        try:
            size = int(query.get("size", ["0"])[0])
            if size not in SIZES:
                raise ValueError
        except ValueError:
            self.send_error(400, "Unsupported benchmark size")
            return
        self.send_json(benchmark(size))

    def send_json(self, payload):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, _format, *_args):
        return


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="SkyShift traffic API and static server")
    parser.add_argument("--port", type=int, default=5177)
    args = parser.parse_args()
    dist = Path(__file__).resolve().parent.parent / "dist"
    handler = partial(Handler, directory=str(dist))
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(server.server_port, flush=True)
        server.serve_forever()
