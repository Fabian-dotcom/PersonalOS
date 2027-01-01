"""Phase-2-QS: Sync-Regressionstest (Offline-Push, Konflikt, Pull-Idempotenz)."""
import json
import subprocess
import sys
import time
import urllib.request

BASE = "http://localhost:8031"  # gleicher Port wie test_phase25 (Server: uvicorn --port 8031)


def req(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE + path, data=data, method=method,
                               headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(r) as res:
        return json.loads(res.read())


def main():
    # Saubere DB für deterministische Läufe (Server neu starten löscht sie nicht)
    import sqlite3, os
    db_file = os.path.join(os.path.dirname(__file__), "..", "server", "data", "phase25.db")
    c = sqlite3.connect(db_file)
    c.execute("DELETE FROM entries WHERE date='2027-01-01'")
    c.execute("DELETE FROM sync_log"); c.commit(); c.close()

    # 1) Offline-Push: 3 Einträge als Batch (wie die App bei erneutem Push)
    batch = {"client": "mobile", "entries": [
        {"category": "mood", "metric": "mood", "value": 4, "unit": "scale_1_10", "date": "2027-01-01"},
        {"category": "mood", "metric": "stress", "value": 2, "unit": "scale_1_10", "date": "2027-01-01"},
        {"category": "health", "metric": "steps", "value": 9000, "unit": "count", "source": "phone", "date": "2027-01-01"},
    ]}
    r = req("POST", "/sync/push", batch)
    assert r["pushed"] == 3, r

    # 2) Pull liefert dieselben Einträge inkl. aller Felder
    pull = req("GET", "/sync/pull")
    got = {e["metric"]: e for e in pull["entries"] if e["date"] == "2027-01-01"}
    assert "mood" in got and got["mood"]["confidence"] == "confirmed"
    assert got["steps"]["source"] == "phone"

    # 3) Konflikt: gleicher Push erneut → last-write-wins, keine Duplikate
    req("POST", "/sync/push", batch)
    pull2 = req("GET", "/sync/pull")
    dup = [(e["metric"], e["source"]) for e in pull2["entries"]
           if e["date"] == "2027-01-01" and e["metric"] == "mood" and e["source"] == "manual"]
    assert len(dup) == 1, f"Duplikat durch Re-Push: {dup}"

    # 4) Vollständigkeit/Export funktioniert
    export = req("GET", "/export")
    assert "entries" in export and len(export["entries"]) >= 3

    print("SYNC-TESTS OK: push, pull, konflikt, export")


if __name__ == "__main__":
    main()
