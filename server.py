"""Serve the website and provide AWS configuration from the local .env file."""

import json
import mimetypes
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse


ROOT = Path(__file__).parent.resolve()
STATIC_DIR = ROOT / "static"


def read_env():
    """Read simple KEY=value settings without requiring a third-party package."""
    values = {}
    env_path = ROOT / ".env"
    if not env_path.exists():
        raise RuntimeError(".env file is missing. Add API_URL and PORT first.")

    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"\'')

    if not values.get("API_URL"):
        raise RuntimeError("API_URL is missing from .env.")
    return values


ENV = read_env()
PORT = int(os.environ.get("PORT", ENV.get("PORT", "8000")))


class Handler(BaseHTTPRequestHandler):
    """Serve website files and the API URL endpoint."""

    def log_message(self, fmt, *args):
        print(f"{self.address_string()} - {fmt % args}")

    def send_json(self, status, data):
        payload = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        path = unquote(urlparse(self.path).path)
        if path in ("/config", "/api/config"):
            config = {"apiUrl": ENV["API_URL"].rstrip("/")}
            return self.send_json(200, config)

        relative_path = "index.html" if path == "/" else path.lstrip("/")
        file_path = (STATIC_DIR / relative_path).resolve()

        if not file_path.is_relative_to(STATIC_DIR) or not file_path.is_file():
            return self.send_error(404)

        content = file_path.read_bytes()
        self.send_response(200)
        self.send_header(
            "Content-Type",
            mimetypes.guess_type(file_path.name)[0] or "application/octet-stream",
        )
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)


if __name__ == "__main__":
    print(f"CloudCloset is available at http://localhost:{PORT}")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
