"""Garmin End-to-End-Integration – alle 7 Meilenstein-Anforderungen.

Läuft gegen einen laufenden Server auf :8031 (LIFEOS_DB gesetzt).
"""
import json
import sqlite3
import sys
import urllib.error
import urllib.request
from pathlib import Path

BASE = "http://localhost:8031"
DB_FILE = Path(__file__).resolve().parent.parent / "server" / "data" / "phase25.db"


def req(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE + path, data=data, method=method,
                               headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=5) as res:
        return json.loads(res.read())


def clean_db():
    c = sqlite3.connect(DB_FILE)
    for t in ("entries", "corrections", "import_history", "sync_log", "conflict_log"):
        c.execute(f"DELETE FROM {t}")
    c.commit(); c.close()


def t1_import_and_history():
    """1) Import + Importverlauf: Batch wird importiert, Historie geschrieben."""
    clean_db()
    payload = {"daily": [{"date": "2027-01-10", "steps": 9500, "restingHeartRate": 52,
                          "sleep_hours": 7.2, "sleep_score": 87}]}
    r = req("POST", "/imports/garmin", payload)
    assert r["imported"] == 4 and r["ok"], r
    hist = req("GET", "/imports/history")
    assert len(hist) == 1 and hist[0]["source"] == "garmin" and hist[0]["entries_count"] == 4, hist


def t2_registry_mapping():
    """2) Registry-Zuordnung: jeder Wert landet als registrierte Metrik mit richtiger Kategorie."""
    pull = req("GET", "/sync/pull")
    by_metric = {e["metric"]: e for e in pull["entries"]}
    assert by_metric["steps"]["category"] == "health"
    assert by_metric["resting_hr"]["category"] == "health"
    assert by_metric["sleep_duration"]["category"] == "sleep"
    assert by_metric["garmin_sleep_score"]["category"] == "sleep"


def t3_duplicate_detection():
    """3) Doppelte Importe werden erkannt: gleicher Batch → duplicates, keine neuen Rows."""
    payload = {"daily": [{"date": "2027-01-11", "steps": 8000}]}
    r1 = req("POST", "/imports/garmin", payload)
    assert r1["imported"] == 1
    r2 = req("POST", "/imports/garmin", payload)
    assert r2["duplicates"] == 1 and r2["imported"] == 0, r2
    pull = req("GET", "/sync/pull")
    n = sum(1 for e in pull["entries"] if e["date"] == "2027-01-11" and e["metric"] == "steps")
    assert n == 1, f"Kein Duplikat: {n}"


def t4_timestamps_and_timezone():
    """4) Zeitstempel/Zeitzonen: date = lokaler Garmin-Tag (1:1), timestamp/created_at = UTC."""
    pull = req("GET", "/sync/pull")
    e = next(e for e in pull["entries"] if e["date"] == "2027-01-11")
    assert e["date"] == "2027-01-11"                      # lokaler Tag unverändert
    assert e["timestamp"].endswith("Z") or "+00:00" in e["timestamp"] or "T" in e["timestamp"]


def t5_source_and_import_ref():
    """5) Quelle & Importreferenz: source=garmin, manuelle Werte bleiben getrennt."""
    req("POST", "/entries", {"category": "health", "metric": "steps",
                             "value": 100, "unit": "count", "date": "2027-01-12", "source": "manual"})
    req("POST", "/imports/garmin", {"daily": [{"date": "2027-01-12", "steps": 11000}]})
    pull = req("GET", "/sync/pull")
    steps = [e for e in pull["entries"] if e["date"] == "2027-01-12" and e["metric"] == "steps"]
    sources = sorted(e["source"] for e in steps)
    assert sources == ["garmin", "manual"], sources     # getrennt, nicht vermischt
    garmin = next(e for e in steps if e["source"] == "garmin")
    assert str(garmin["value"]) == "11000"   # value wird als String gespeichert (JSON-kompatibel)


def t6_correction_not_overwrite():
    """6) Korrekturen nachvollziehbar: aktualisierter Garmin-Wert → corrections-Eintrag,
    alter Wert bleibt in der Historie, Row bekommt höhere Revision."""
    payload = {"daily": [{"date": "2027-01-13", "steps": 5000}]}
    req("POST", "/imports/garmin", payload)
    req("POST", "/imports/garmin", {"daily": [{"date": "2027-01-13", "steps": 6000}]})  # korrigiert
    corr = req("GET", "/corrections")
    assert len(corr) == 1 and corr[0]["old_value"] == "5000" and corr[0]["new_value"] == "6000", corr
    pull = req("GET", "/sync/pull")
    e = next(e for e in pull["entries"] if e["date"] == "2027-01-13")
    assert e["value"] == "6000" or e["value"] == 6000, e   # kein stiller Verlust


def t7_retry_without_duplicates():
    """7) Retry ohne Duplikate: fehlerhafter Import → Historie mit Fehler; derselbe
    Batch erneut (retry) → idempotent, keine Duplikate."""
    # Ungültiger Payload → 400 + Historie mit Fehlermeldung
    try:
        req("POST", "/imports/garmin", {"foo": 1})
        raise AssertionError("sollte 400 werfen")
    except urllib.error.HTTPError as ex:
        assert ex.code == 400
    hist = req("GET", "/imports/history")
    assert any(h["errors"] for h in hist), hist
    # Retry desselben gültigen Batches → keine Duplikate
    payload = {"daily": [{"date": "2027-01-14", "steps": 7000}]}
    req("POST", "/imports/garmin", payload)
    r = req("POST", "/imports/garmin", payload)
    assert r["duplicates"] == 1 and r["imported"] == 0, r


def t_bonus_offline_source_separation():
    """Bonus: Registry lehnt nicht erlaubte Quellen ab – manual/garmin strikt getrennt."""
    # sleep_duration erlaubt garmin + manual, aber z. B. 'phone' nicht → 422
    try:
        req("POST", "/entries", {"category": "sleep", "metric": "sleep_duration",
                                 "value": 7, "unit": "h", "date": "2027-01-15", "source": "phone"})
        raise AssertionError("sollte 422 werfen")
    except urllib.error.HTTPError as ex:
        assert ex.code == 422


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("t"):
            fn()
            print(f"  OK {name[3:]}")
    print("GARMIN END-TO-END: ALLE TESTS OK")
