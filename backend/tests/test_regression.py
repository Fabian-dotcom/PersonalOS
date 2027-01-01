"""Regressionstests für die übernommene AthletOS-Logik.

Referenzwerte aus reference/AthletOS/src/lib/recovery.ts und garmin.ts –
die Python-Ports müssen identische Ergebnisse liefern.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from backend.services.athletic import compute_recovery
from backend.integrations.garmin import validate_garmin_payload, daily_to_entries


def test_recovery_good():
    # Guter Zustand, keine harten Trainings → Score nahe 100
    r = compute_recovery({"fatigue": 1, "soreness": 1, "sleep_quality": 5, "wellbeing": 5, "sleep_hours": 8}, [])
    assert r["score"] == 100, r
    assert r["level"] == "gut" and r["hard_today"] is True

def test_recovery_tired():
    # fatigue=5, soreness=5, quality=1, wellbeing=1 → 100 -36 -24 -20 -16 = 4
    r = compute_recovery({"fatigue": 5, "soreness": 5, "sleep_quality": 1, "wellbeing": 1}, [])
    assert r["score"] == 4, r
    assert r["level"] == "kritisch" and r["hard_today"] is False

def test_recovery_tired_no_sleep():
    # zusätzlich sleep_hours < 6.5: -36 -24 -20 -16 -10 = -6 → geclamped auf 0
    r = compute_recovery({"fatigue": 5, "soreness": 5, "sleep_quality": 1, "wellbeing": 1, "sleep_hours": 5}, [])
    assert r["score"] == 0 and r["level"] == "kritisch"

def test_recovery_hard_trainings():
    entry = {"fatigue": 1, "soreness": 1, "sleep_quality": 5, "wellbeing": 5, "sleep_hours": 8}
    from datetime import date, timedelta
    trainings = [{"rpe": 8, "date": date.today().isoformat()}, {"rpe": 9, "date": (date.today() - timedelta(days=1)).isoformat()}]
    r = compute_recovery(entry, trainings)
    assert r["score"] == 85, r  # 100 - 15 (2 harte Einheiten in 3 Tagen)

def test_garmin_validation():
    ok, err, daily = validate_garmin_payload({
        "daily": [
            {"calendarDate": "2027-01-01", "steps": 8000, "restingHeartRate": 55,
             "sleepingSeconds": 25200, "sleep_score": 85},
            {"date": "kein-datum", "steps": 1},        # invalide → übersprungen
            None,                                        # invalide → übersprungen
        ]})
    assert ok and err is None and len(daily) == 1
    d = daily[0]
    assert d["steps"] == 8000
    assert d["sleep_hours"] == 7.0
    assert d["sleep_score"] == 85

def test_garmin_invalid():
    ok, err, _ = validate_garmin_payload({"foo": 1})
    assert not ok and err


def test_garmin_rejects_invalid_dates_and_out_of_range_values():
    ok, _, daily = validate_garmin_payload({"daily": [
        {"date": "2027-99-99", "steps": 100},
        {"date": "2027-01-02", "steps": -1, "restingHeartRate": 500, "sleep_hours": 27, "sleep_score": 200},
    ]})
    assert not ok and daily == []

def test_garmin_to_entries():
    ok, _, daily = validate_garmin_payload({"daily": [
        {"date": "2027-01-01", "steps": 8000, "resting_hr": 55, "sleep_hours": 7.0, "sleep_score": 85}]})
    entries = daily_to_entries(daily)
    metrics = {e["metric"]: e for e in entries}
    assert set(metrics) == {"steps", "resting_hr", "sleep_duration", "garmin_sleep_score"}
    assert all(e["source"] == "garmin" and e["confidence"] == "confirmed" for e in entries)
    assert metrics["resting_hr"]["category"] == "health"
    assert metrics["garmin_sleep_score"]["category"] == "sleep"

if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn()
            print(f"  OK {name}")
    print("REGRESSION-TESTS OK")
