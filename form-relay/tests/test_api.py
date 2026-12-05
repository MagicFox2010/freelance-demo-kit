"""HTTP integration tests. No third-party test or HTTP libraries required."""
import concurrent.futures
import csv
import http.client
import io
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import FormRelayServer, Store, seed_demo


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / "test.sqlite3"
        self.start()

    def start(self):
        self.server = FormRelayServer(("127.0.0.1", 0), Store(self.path))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_port

    def stop(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join(timeout=3)

    def tearDown(self):
        self.stop(); self.temp.cleanup()

    def call(self, method, path, body=None, key=None, headers=None, raw=None, decode=True):
        data = raw if raw is not None else json.dumps(body).encode() if body is not None else None
        supplied = {"Content-Type": "application/json"} if data is not None else {}
        if key is not None: supplied["Idempotency-Key"] = key
        supplied.update(headers or {})
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=4)
        try:
            conn.request(method, path, body=data, headers=supplied)
            response = conn.getresponse()
            payload = response.read()
            result = json.loads(payload) if decode and "application/json" in response.getheader("Content-Type", "") else payload
            return response.status, result, dict(response.getheaders())
        finally:
            conn.close()

    @staticmethod
    def payload(**changes):
        return {"name": "Test Person", "email": "person@example.test", "company": "Synthetic Studio", "service": "Automation", "priority": "normal", "message": "Collect structured requests and export them for review.", **changes}

    def create(self, key="test-key-0001", **changes):
        status, data, _ = self.call("POST", "/api/requests", self.payload(**changes), key)
        self.assertEqual(status, 201)
        return data["request"]

    def test_create_validation_and_detail(self):
        record = self.create(email=" PERSON@example.test ")
        self.assertEqual(record["email"], "person@example.test")
        self.assertEqual(record["status"], "new")
        status, data, _ = self.call("GET", "/api/requests/" + record["id"])
        self.assertEqual(status, 200); self.assertEqual(len(data["events"]), 1)
        self.assertEqual(data["allowed_transitions"], ["triaged", "cancelled"])

    def test_invalid_json_root_utf8_and_nonfinite(self):
        for raw in [b'{', b'\xff', b'{"rate":NaN}', b'[' * 16000]:
            status, data, _ = self.call("POST", "/api/requests", key="test-bad-json", raw=raw)
            self.assertEqual(status, 400); self.assertEqual(data["error"]["code"], "invalid_json")
        self.assertEqual(self.call("POST", "/api/requests", [], "test-bad-root")[0], 422)

    def test_field_validation_does_not_write(self):
        for change in [{"name":""}, {"email":"wrong"}, {"service":"Unknown"}, {"priority":[]}, {"message":"short"}, {"company":"x"*121}, {"name":"two\nlines"}]:
            status, data, _ = self.call("POST", "/api/requests", self.payload(**change), "test-invalid")
            self.assertEqual(status, 422); self.assertTrue(data["error"]["fields"])
        self.assertEqual(self.call("GET", "/api/requests")[1]["total"], 0)

    def test_required_key_and_conflicting_reuse(self):
        self.assertEqual(self.call("POST", "/api/requests", self.payload())[0], 400)
        row = self.create()
        status, data, headers = self.call("POST", "/api/requests", self.payload(), "test-key-0001")
        self.assertEqual(status, 200); self.assertTrue(data["replayed"])
        self.assertEqual(data["request"]["id"], row["id"])
        self.assertEqual(headers["Idempotency-Replayed"], "true")
        status, data, _ = self.call("POST", "/api/requests", self.payload(message="A different valid message."), "test-key-0001")
        self.assertEqual(status, 409); self.assertEqual(data["error"]["code"], "idempotency_conflict")
        self.assertEqual(len(self.call("GET", "/api/requests/" + row["id"])[1]["events"]), 1)

    def test_content_dedupe_records_alias_and_audit(self):
        row = self.create()
        status, data, _ = self.call("POST", "/api/requests", self.payload(), "test-key-alias")
        self.assertEqual(status, 200); self.assertTrue(data["deduplicated"])
        self.assertEqual(data["request"]["id"], row["id"])
        self.assertEqual(self.call("GET", "/api/requests")[1]["total"], 1)
        self.assertEqual(self.call("GET", "/api/requests/" + row["id"])[1]["events"][-1]["kind"], "duplicate_prevented")
        self.assertEqual(self.call("POST", "/api/requests", self.payload(name="Different Person"), "test-key-alias")[0], 409)

    def test_status_transitions_version_conflict_and_terminal_state(self):
        row = self.create(); route = "/api/requests/" + row["id"] + "/status"
        self.assertEqual(self.call("PATCH", route, {"status":"completed", "expected_version":1})[0], 409)
        for version, state in enumerate(["triaged", "in_progress", "blocked", "in_progress", "completed"], 1):
            status, data, _ = self.call("PATCH", route, {"status":state,"expected_version":version,"note":"Reviewed the sample."})
            self.assertEqual(status, 200); self.assertEqual(data["request"]["version"], version + 1)
        self.assertEqual(data["allowed_transitions"], [])
        self.assertEqual(self.call("PATCH", route, {"status":"triaged", "expected_version":1})[1]["error"]["code"], "version_conflict")
        self.assertEqual(self.call("PATCH", route, {"status":"new", "expected_version":6})[0], 409)
        self.assertEqual(len(data["events"]), 6)

    def test_status_payload_errors_are_client_errors(self):
        row = self.create(); route = "/api/requests/" + row["id"] + "/status"
        for body in [{"status":[], "expected_version":1}, {"status":"triaged","expected_version":True}, {"status":"triaged"}, {"status":"triaged","expected_version":1,"note":"x"*501}]:
            self.assertEqual(self.call("PATCH", route, body)[0], 422)

    def test_restart_preserves_request_status_audit_and_key(self):
        row = self.create()
        self.call("PATCH", "/api/requests/" + row["id"] + "/status", {"status":"triaged","expected_version":1})
        self.stop(); self.start()
        detail = self.call("GET", "/api/requests/" + row["id"])[1]
        self.assertEqual(detail["request"]["status"], "triaged"); self.assertEqual(len(detail["events"]), 2)
        self.assertTrue(self.call("POST", "/api/requests", self.payload(), "test-key-0001")[1]["replayed"])

    def test_exports_are_deterministic_and_csv_safe(self):
        row = self.create(name='=HYPERLINK("https://example.test")', company='+SUM(1,2)', message='@formula\nA multiline "quoted", description.')
        one = self.call("GET", "/api/export.csv")[1]
        self.assertEqual(one, self.call("GET", "/api/export.csv")[1])
        rows = list(csv.DictReader(io.StringIO(one.decode("utf-8-sig"))))
        self.assertTrue(rows[0]["name"].startswith("'=")); self.assertTrue(rows[0]["company"].startswith("'+")); self.assertTrue(rows[0]["message"].startswith("'@"))
        self.assertIn('\nA multiline "quoted", description.', rows[0]["message"])
        export = self.call("GET", "/api/export.json")[1]
        self.assertEqual(export, self.call("GET", "/api/export.json")[1]); self.assertEqual(export["events"][0]["request_id"], row["id"])
        self.assertEqual(self.call("GET", "/api/export.json", decode=False)[1], self.call("GET", "/api/export.json", decode=False)[1])

    def test_concurrent_retries_create_one_record(self):
        def submit(_): return self.call("POST", "/api/requests", self.payload(), "parallel-key-01")[0]
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            results = list(pool.map(submit, range(6)))
        self.assertEqual(results.count(201), 1); self.assertEqual(results.count(200), 5)
        self.assertEqual(self.call("GET", "/api/requests")[1]["total"], 1)

    def test_origin_host_and_private_file_protection(self):
        self.assertEqual(self.call("GET", "/api/meta", headers={"Host":"evil.example"})[0], 403)
        self.assertEqual(self.call("POST", "/api/requests", self.payload(), "test-foreign", {"Origin":"https://evil.example"})[0], 403)
        for path in ["/server.py", "/data/formrelay.sqlite3", "/../server.py", "/%2e%2e/server.py"]:
            self.assertEqual(self.call("GET", path)[0], 404)
        self.assertEqual(self.call("OPTIONS", "/api/requests")[0], 405)

    def test_filters_pagination_and_literal_search(self):
        self.create(company="100% Studio")
        self.create("another-valid-key", email="other@example.test", company="Different Studio")
        result = self.call("GET", "/api/requests?q=%25")[1]
        self.assertEqual(result["total"], 1)
        result = self.call("GET", "/api/requests?limit=1&offset=1")[1]
        self.assertEqual(len(result["requests"]), 1); self.assertEqual(result["total"], 2)
        self.assertEqual(self.call("GET", "/api/requests?limit=nope")[0], 422)
        self.assertEqual(self.call("GET", "/api/requests?status=unknown")[0], 422)

    def test_oversize_and_media_type(self):
        self.assertEqual(self.call("POST", "/api/requests", key="test-oversize", raw=b'x'*32769)[0], 413)
        self.assertEqual(self.call("POST", "/api/requests", raw=b'{}', headers={"Content-Type":"text/plain"})[0], 415)

    def test_seed_is_repeatable_and_loopback_is_required(self):
        seed_demo(self.server.store); seed_demo(self.server.store)
        self.assertEqual(self.call("GET", "/api/requests")[1]["total"], 8)
        with self.assertRaises(ValueError): FormRelayServer(("0.0.0.0", 0), self.server.store)

    def test_public_ui_assets_and_preview_are_served(self):
        for path in ["/", "/styles.css", "/app.js", "/favicon.svg", "/assets/dm-sans-regular.ttf", "/preview-data.json"]:
            status, body, headers = self.call("GET", path, decode=False)
            self.assertEqual(status, 200, path)
            self.assertEqual(len(body), int(headers["Content-Length"]))
            self.assertEqual(headers["X-Content-Type-Options"], "nosniff")
            self.assertIn("connect-src 'self'", headers["Content-Security-Policy"])
        preview = self.call("GET", "/preview-data.json")[1]
        self.assertEqual(len(preview["requests"]), 8)
        self.assertEqual(self.call("GET", "/api/requests")[1]["total"], 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
