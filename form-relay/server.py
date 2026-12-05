"""FormRelay: a loopback-only intake demo using Python's standard library."""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import mimetypes
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent
MAX_BODY = 32768
SERVICES = ("Website", "Automation", "Data cleanup", "Other")
PRIORITIES = ("low", "normal", "high")
TRANSITIONS = {
    "new": ("triaged", "cancelled"),
    "triaged": ("in_progress", "cancelled"),
    "in_progress": ("blocked", "completed", "cancelled"),
    "blocked": ("in_progress", "cancelled"),
    "completed": (),
    "cancelled": (),
}
FIELD_LIMITS = {"name": 100, "email": 254, "company": 120, "message": 3000}
PUBLIC_FILES = {"index.html", "styles.css", "app.js", "preview-data.json", "favicon.svg"}
ASSET_FILES = {"assets/dm-sans-regular.ttf", "assets/dm-sans-medium.ttf", "assets/dm-sans-bold.ttf"}


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, fields: dict | None = None):
        self.status, self.code, self.message, self.fields = status, code, message, fields or {}
        super().__init__(message)


def canonical(value) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def timestamp() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def request_id(value: int) -> str:
    return f"FR-{value:04d}"


def normalize_payload(value) -> dict:
    if not isinstance(value, dict):
        raise ApiError(422, "validation_error", "Send a JSON object with the request fields.")
    allowed = set(FIELD_LIMITS) | {"service", "priority"}
    if set(value) - allowed:
        raise ApiError(422, "validation_error", "The request contains unknown fields.")
    result, errors = {}, {}
    for field, maximum in FIELD_LIMITS.items():
        raw = value.get(field, "" if field == "company" else None)
        if not isinstance(raw, str):
            errors[field] = "Enter text."
            continue
        clean = raw.replace("\r\n", "\n").strip()
        if re.search(r"[\x00-\x08\x0b-\x1f\x7f]", clean) or (field != "message" and re.search(r"[\n\t]", clean)):
            errors[field] = "Remove control characters."
        elif len(clean) > maximum:
            errors[field] = f"Use {maximum} characters or fewer."
        elif not clean and field != "company":
            errors[field] = "This field is required."
        result[field] = clean
    if "email" in result:
        result["email"] = result["email"].lower()
        if not re.fullmatch(r"[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+", result["email"]):
            errors["email"] = "Enter a valid email address."
    if "message" in result and len(result["message"]) < 10:
        errors["message"] = "Describe the request in at least 10 characters."
    for field, choices, default in (("service", SERVICES, None), ("priority", PRIORITIES, "normal")):
        selection = value.get(field, default)
        if selection not in choices:
            errors[field] = "Choose one of the listed options."
        else:
            result[field] = selection
    if errors:
        raise ApiError(422, "validation_error", "Review the highlighted fields.", errors)
    return result


def csv_safe(value) -> str:
    result = str(value if value is not None else "")
    if re.match(r"^[\s\x00-\x1f]*[=+@-]", result) or result.startswith(("\t", "\r")):
        result = "'" + result
    return result


class Store:
    def __init__(self, path: Path | str):
        self.path = Path(path).resolve()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as db:
            db.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS requests (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    payload_hash TEXT NOT NULL UNIQUE,
                    name TEXT NOT NULL, email TEXT NOT NULL, company TEXT NOT NULL,
                    service TEXT NOT NULL, priority TEXT NOT NULL, message TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'new', version INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS idempotency (
                    key TEXT PRIMARY KEY, payload_hash TEXT NOT NULL,
                    request_id INTEGER NOT NULL REFERENCES requests(id)
                );
                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    request_id INTEGER NOT NULL REFERENCES requests(id),
                    kind TEXT NOT NULL, from_status TEXT, to_status TEXT,
                    note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
                );
            """)

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    @staticmethod
    def row(row) -> dict:
        result = dict(row)
        result.pop("payload_hash", None)
        result["id"] = request_id(result["id"])
        return result

    @staticmethod
    def numeric_id(public_id: str) -> int:
        if not re.fullmatch(r"FR-\d{4,12}", public_id):
            raise ApiError(404, "not_found", "That request was not found.")
        return int(public_id[3:])

    def create(self, value, key: str) -> tuple[dict, bool, bool]:
        if not isinstance(key, str) or not re.fullmatch(r"[A-Za-z0-9_.:-]{8,80}", key):
            raise ApiError(400, "idempotency_required", "Send an Idempotency-Key of 8–80 letters, digits, dots, colons, hyphens or underscores.")
        payload = normalize_payload(value)
        digest = hashlib.sha256(canonical(payload).encode()).hexdigest()
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            previous = db.execute("SELECT * FROM idempotency WHERE key=?", (key,)).fetchone()
            if previous:
                if previous["payload_hash"] != digest:
                    raise ApiError(409, "idempotency_conflict", "This submission key already belongs to different request data. Use a new key for a new request.")
                record = db.execute("SELECT * FROM requests WHERE id=?", (previous["request_id"],)).fetchone()
                return self.row(record), True, False
            existing = db.execute("SELECT * FROM requests WHERE payload_hash=?", (digest,)).fetchone()
            if existing:
                ident = existing["id"]
                db.execute("INSERT INTO idempotency VALUES(?,?,?)", (key, digest, ident))
                db.execute("INSERT INTO events(request_id,kind,note,created_at) VALUES(?,?,?,?)", (ident, "duplicate_prevented", "An identical submission with a new key was linked to this request.", timestamp()))
                return self.row(existing), False, True
            now = timestamp()
            cursor = db.execute("""INSERT INTO requests(payload_hash,name,email,company,service,priority,message,created_at,updated_at)
                VALUES(?,?,?,?,?,?,?,?,?)""", (digest, payload["name"], payload["email"], payload["company"], payload["service"], payload["priority"], payload["message"], now, now))
            ident = cursor.lastrowid
            db.execute("INSERT INTO idempotency VALUES(?,?,?)", (key, digest, ident))
            db.execute("INSERT INTO events(request_id,kind,to_status,note,created_at) VALUES(?,?,?,?,?)", (ident, "created", "new", "Received through the local intake API.", now))
            return self.row(db.execute("SELECT * FROM requests WHERE id=?", (ident,)).fetchone()), False, False

    def list(self, status="", query="", limit=100, offset=0) -> dict:
        if status and status not in TRANSITIONS:
            raise ApiError(422, "validation_error", "Unknown status filter.")
        if len(query) > 100 or not 1 <= limit <= 100 or offset < 0 or offset > 100000:
            raise ApiError(422, "validation_error", "Use a search up to 100 characters, limit 1–100 and a nonnegative offset.")
        clauses, values = [], []
        if status:
            clauses.append("status=?"); values.append(status)
        if query:
            clauses.append("(instr(lower(name),?) OR instr(lower(email),?) OR instr(lower(company),?) OR instr(lower(message),?))")
            values.extend([query.lower()] * 4)
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        with self.connection() as db:
            db.execute("BEGIN")
            count = db.execute("SELECT count(*) FROM requests" + where, values).fetchone()[0]
            records = db.execute("SELECT * FROM requests" + where + " ORDER BY id DESC LIMIT ? OFFSET ?", values + [limit, offset]).fetchall()
            counts = dict.fromkeys(TRANSITIONS, 0)
            counts.update({r["status"]: r["n"] for r in db.execute("SELECT status,count(*) AS n FROM requests GROUP BY status")})
            return {"requests": [self.row(r) for r in records], "total": count, "limit": limit, "offset": offset, "counts": counts}

    def detail(self, public_id: str) -> dict:
        ident = self.numeric_id(public_id)
        with self.connection() as db:
            db.execute("BEGIN")
            record = db.execute("SELECT * FROM requests WHERE id=?", (ident,)).fetchone()
            if not record:
                raise ApiError(404, "not_found", "That request was not found.")
            events = [dict(e) for e in db.execute("SELECT id,kind,from_status,to_status,note,created_at FROM events WHERE request_id=? ORDER BY id", (ident,))]
            return {"request": self.row(record), "events": events, "allowed_transitions": list(TRANSITIONS[record["status"]])}

    def transition(self, public_id: str, value) -> dict:
        if not isinstance(value, dict) or set(value) - {"status", "expected_version", "note"}:
            raise ApiError(422, "validation_error", "Send status, expected_version and an optional note.")
        status, version, note = value.get("status"), value.get("expected_version"), value.get("note", "")
        if not isinstance(status, str) or status not in TRANSITIONS or type(version) is not int or version < 1:
            raise ApiError(422, "validation_error", "Choose a valid status and send the current integer version.")
        if not isinstance(note, str) or len(note) > 500 or re.search(r"[\x00-\x08\x0b-\x1f\x7f]", note):
            raise ApiError(422, "validation_error", "The audit note must be text up to 500 characters without control characters.")
        ident = self.numeric_id(public_id)
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM requests WHERE id=?", (ident,)).fetchone()
            if not row:
                raise ApiError(404, "not_found", "That request was not found.")
            if row["version"] != version:
                raise ApiError(409, "version_conflict", "This request changed since you opened it. Refresh the inbox before trying again.")
            if status != row["status"]:
                if status not in TRANSITIONS[row["status"]]:
                    raise ApiError(409, "invalid_transition", "That status change is not allowed. Follow the available next steps.")
                now = timestamp()
                db.execute("UPDATE requests SET status=?,version=version+1,updated_at=? WHERE id=?", (status, now, ident))
                db.execute("INSERT INTO events(request_id,kind,from_status,to_status,note,created_at) VALUES(?,?,?,?,?,?)", (ident, "status_changed", row["status"], status, note.strip(), now))
        return self.detail(public_id)

    def export_json(self) -> bytes:
        with self.connection() as db:
            db.execute("BEGIN")
            data = {"schema_version": 1, "requests": [self.row(r) for r in db.execute("SELECT * FROM requests ORDER BY id")],
                    "events": [dict(r) for r in db.execute("SELECT id,request_id,kind,from_status,to_status,note,created_at FROM events ORDER BY id")]}
        for event in data["events"]:
            event["request_id"] = request_id(event["request_id"])
        return (json.dumps(data, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode("utf-8")

    def export_csv(self) -> bytes:
        columns = ["id", "name", "email", "company", "service", "priority", "status", "message", "version", "created_at", "updated_at"]
        output = io.StringIO(newline="")
        writer = csv.writer(output, quoting=csv.QUOTE_ALL, lineterminator="\r\n")
        writer.writerow(columns)
        with self.connection() as db:
            for record in db.execute("SELECT * FROM requests ORDER BY id"):
                row = self.row(record)
                writer.writerow(csv_safe(row[c]) for c in columns)
        return ("\ufeff" + output.getvalue()).encode("utf-8")


class FormRelayServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, store):
        if address[0] != "127.0.0.1":
            raise ValueError("FormRelay only binds to 127.0.0.1.")
        self.store = store
        super().__init__(address, Handler)


class Handler(BaseHTTPRequestHandler):
    server_version = "FormRelay/1.0"

    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def log_message(self, *_):
        pass  # Request text and email addresses are not written to logs.

    def send_bytes(self, status, body, content_type, headers=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, status, data, headers=None):
        self.send_bytes(status, canonical(data).encode("utf-8"), "application/json; charset=utf-8", headers)

    def check_origin(self):
        port = self.server.server_port
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        if self.headers.get("Host") not in hosts:
            raise ApiError(403, "host_rejected", "Use the local FormRelay address printed by the server.")
        origin = self.headers.get("Origin")
        if origin and origin not in {"http://" + h for h in hosts}:
            raise ApiError(403, "origin_rejected", "Cross-origin access is not allowed.")

    def read_json(self):
        if self.headers.get("Transfer-Encoding"):
            raise ApiError(400, "invalid_body", "Chunked request bodies are not supported.")
        if self.headers.get_content_type() != "application/json":
            raise ApiError(415, "unsupported_media_type", "Use Content-Type: application/json.")
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise ApiError(411, "length_required", "Send a Content-Length header.")
        if length <= 0 or length > MAX_BODY:
            raise ApiError(413, "body_too_large", "Use a nonempty JSON body up to 32 KiB.")
        raw = self.rfile.read(length)
        if len(raw) != length:
            raise ApiError(400, "invalid_json", "The request body was incomplete.")
        try:
            return json.loads(raw.decode("utf-8"), parse_constant=lambda _: (_ for _ in ()).throw(ValueError("Nonfinite number")))
        except (ValueError, UnicodeError, RecursionError):
            raise ApiError(400, "invalid_json", "The request body must be valid UTF-8 JSON.")

    def do_GET(self):
        self.dispatch("GET")

    def do_POST(self):
        self.dispatch("POST")

    def do_PATCH(self):
        self.dispatch("PATCH")

    def do_OPTIONS(self):
        self.dispatch("OPTIONS")

    def dispatch(self, method):
        try:
            self.check_origin()
            path = urlsplit(self.path).path
            query = parse_qs(urlsplit(self.path).query)
            store = self.server.store
            if method == "GET" and path == "/api/meta":
                return self.send_json(200, {"app": "FormRelay", "mode": "local_demo", "services": SERVICES, "priorities": PRIORITIES, "statuses": list(TRANSITIONS)})
            if path == "/api/requests" and method == "POST":
                row, replay, duplicate = store.create(self.read_json(), self.headers.get("Idempotency-Key", ""))
                return self.send_json(200 if replay or duplicate else 201, {"request": row, "replayed": replay, "deduplicated": duplicate}, {"Location": "/api/requests/" + row["id"], "Idempotency-Replayed": str(replay).lower()})
            if path == "/api/requests" and method == "GET":
                try:
                    limit, offset = int(query.get("limit", ["100"])[0]), int(query.get("offset", ["0"])[0])
                except ValueError:
                    raise ApiError(422, "validation_error", "Pagination values must be integers.")
                return self.send_json(200, store.list(query.get("status", [""])[0], query.get("q", [""])[0], limit, offset))
            match = re.fullmatch(r"/api/requests/(FR-\d{4,12})(/status)?", path)
            if match and method == "GET" and not match.group(2):
                return self.send_json(200, store.detail(match.group(1)))
            if match and method == "PATCH" and match.group(2):
                return self.send_json(200, store.transition(match.group(1), self.read_json()))
            if path in ("/api/export.csv", "/api/export.json") and method == "GET":
                kind = path.rsplit(".", 1)[1]
                body = store.export_csv() if kind == "csv" else store.export_json()
                return self.send_bytes(200, body, ("text/csv" if kind == "csv" else "application/json") + "; charset=utf-8", {"Content-Disposition": f'attachment; filename="formrelay-requests.{kind}"'})
            if path.startswith("/api/"):
                raise ApiError(404 if method == "GET" else 405, "not_found" if method == "GET" else "method_not_allowed", "That API route or method is not available.")
            if method != "GET":
                raise ApiError(405, "method_not_allowed", "Use the documented API routes.")
            name = "index.html" if path == "/" else path.lstrip("/")
            if name not in PUBLIC_FILES | ASSET_FILES:
                raise ApiError(404, "not_found", "That file was not found.")
            asset = ROOT / name
            if not asset.is_file():
                raise ApiError(404, "not_found", "That file was not found.")
            mime = mimetypes.guess_type(name)[0] or "application/octet-stream"
            self.send_bytes(200, asset.read_bytes(), mime + ("; charset=utf-8" if mime.startswith("text/") or name.endswith(".js") else ""))
        except ApiError as error:
            self.send_json(error.status, {"error": {"code": error.code, "message": error.message, "fields": error.fields}})
        except (sqlite3.Error, OSError, ValueError, TypeError):
            self.send_json(500, {"error": {"code": "server_error", "message": "The local service could not complete this request. Try again; no external action was taken.", "fields": {}}})


def seed_demo(store: Store):
    rows = json.loads((ROOT / "seed-requests.json").read_text(encoding="utf-8"))
    for index, item in enumerate(rows):
        target = item.pop("demo_status", "new")
        row, replay, duplicate = store.create(item, "demo-seed-" + str(index).zfill(3))
        if replay or duplicate:
            continue
        sequence = {"new": [], "triaged": ["triaged"], "in_progress": ["triaged", "in_progress"], "blocked": ["triaged", "in_progress", "blocked"], "completed": ["triaged", "in_progress", "completed"]}[target]
        for status in sequence:
            row = store.transition(row["id"], {"status": status, "expected_version": row["version"], "note": "Synthetic demo progression."})["request"]


def main():
    parser = argparse.ArgumentParser(description="Run the local FormRelay demonstration.")
    parser.add_argument("--port", type=int, default=8771)
    parser.add_argument("--db", type=Path, default=ROOT / "data" / "formrelay.sqlite3")
    parser.add_argument("--seed-demo", action="store_true", help="Add eight synthetic requests once; safe to repeat.")
    args = parser.parse_args()
    store = Store(args.db)
    if args.seed_demo:
        seed_demo(store)
    with FormRelayServer(("127.0.0.1", args.port), store) as server:
        print(f"FormRelay local demo: http://127.0.0.1:{server.server_port}/", flush=True)
        print("Synthetic data only. No authentication, email delivery or external integrations.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
