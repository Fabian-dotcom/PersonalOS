"""Garmin-Import – Portierung aus reference/AthletOS/src/lib/garmin.ts.

Gleiches Schema (`GarminDaily`), gleiche Validierung. Sobald OAuth-Backend
steht, wird `fetch_from_garmin_connect` ergänzt – das Datenschema bleibt.
"""
from __future__ import annotations

import re

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

FIELDS = ("steps", "resting_heart_rate", "sleep_hours", "sleep_score")


def validate_garmin_payload(raw) -> tuple[bool, str | None, list[dict]]:
    """Portiert aus `validateGarminPayload` – akzeptiert athletic-os und
    Garmin-Daily-Summary-Exporte (alle bekannten Feld-Aliasse)."""
    if not isinstance(raw, dict):
        return False, "Kein JSON-Objekt.", []
    daily = raw.get("daily") if isinstance(raw.get("daily"), list) else raw if isinstance(raw, list) else None
    if daily is None:
        return False, 'Kein "daily"-Array gefunden.', []
    out: list[dict] = []
    for d in daily:
        if not isinstance(d, dict):
            continue
        date = d.get("date") or d.get("calendarDate") or d.get("day")
        if not isinstance(date, str) or not DATE_RE.match(date):
            continue
        out.append({
            "date": date,
            "steps": d.get("steps") if isinstance(d.get("steps"), (int, float)) else None,
            "resting_heart_rate": d.get("restingHeartRate") if isinstance(d.get("restingHeartRate"), (int, float))
                                   else d.get("resting_hr") if isinstance(d.get("resting_hr"), (int, float)) else None,
            "sleep_hours": d.get("sleep_hours") if isinstance(d.get("sleep_hours"), (int, float))
                           else (d.get("sleepingSeconds") / 3600 if isinstance(d.get("sleepingSeconds"), (int, float)) else None),
            "sleep_score": d.get("sleep_score") if isinstance(d.get("sleep_score"), (int, float)) else None,
        })
    if not out:
        return False, "Keine gültigen Tageseinträge (ISO-Datum erforderlich).", []
    return True, None, out


def daily_to_entries(daily: list[dict]) -> list[dict]:
    """Garmin-Tageswerte → universelle entries (gleiche Kategorie, vergleichbar
    mit manuellen Werten, aber `source: garmin` und objektiv getrennt)."""
    entries = []
    for d in daily:
        mapping = {
            "steps": ("health", "steps", "count"),
            "resting_heart_rate": ("health", "resting_hr", "bpm"),
            "sleep_hours": ("sleep", "sleep_duration", "h"),
            "sleep_score": ("sleep", "garmin_sleep_score", "count"),
        }
        for field, (cat, metric, unit) in mapping.items():
            if d.get(field) is not None:
                entries.append({
                    "category": cat, "metric": metric, "value": d[field],
                    "unit": unit, "source": "garmin", "confidence": "confirmed",
                    "date": d["date"],
                })
    return entries
