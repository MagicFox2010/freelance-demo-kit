"""Rebuild the read-only synthetic preview without touching the local workspace."""
import json
import tempfile
from pathlib import Path
from server import ROOT, Store, seed_demo


def build_preview():
    with tempfile.TemporaryDirectory() as temporary:
        store = Store(Path(temporary) / "preview.sqlite3")
        seed_demo(store)
        with store.connection() as db:
            # Fixed illustrative timestamps keep repeated builds byte-for-byte stable.
            db.execute("UPDATE requests SET created_at='2026-12-05T09:00:00.000Z',updated_at='2026-12-05T10:00:00.000Z'")
            db.execute("UPDATE events SET created_at='2026-12-05T10:00:00.000Z'")
        data = store.list()
        data["demo"] = "Synthetic read-only examples. No real customers or deliveries."
        data["details"] = {row["id"]: store.detail(row["id"]) for row in data["requests"]}
        (ROOT / "preview-data.json").write_text(json.dumps(data, indent=2, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")


if __name__ == "__main__":
    build_preview()
