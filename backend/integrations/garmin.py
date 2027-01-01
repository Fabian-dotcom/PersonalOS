"""Garmin-Import – Portierung aus reference/AthletOS/src/lib/garmin.ts.

Gleiches Schema (`GarminDaily`), gleiche Validierung. Sobald OAuth-Backend
steht, wird `fetch_from_garmin_connect` ergänzt – das Datenschema bleibt.
"""
from __future__ import annotations

import re
from datetime import date as calendar_date
import hashlib
import json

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
        try:
            calendar_date.fromisoformat(date)
        except ValueError:
            continue
        def number(*keys):
            value = next((d.get(key) for key in keys if d.get(key) is not None), None)
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= 200000:
                return None
            return value

        resting_hr = number("restingHeartRate", "resting_hr")
        if resting_hr is not None and not 20 <= resting_hr <= 250:
            resting_hr = None
        sleep_hours = number("sleep_hours")
        if sleep_hours is None and isinstance(d.get("sleepingSeconds"), (int, float)) and not isinstance(d.get("sleepingSeconds"), bool):
            sleep_hours = d["sleepingSeconds"] / 3600
        if sleep_hours is not None and not 0 <= sleep_hours <= 24:
            sleep_hours = None
        sleep_score = number("sleep_score")
        if sleep_score is not None and sleep_score > 100:
            sleep_score = None
        normalized = {
            "date": date,
            "steps": number("steps"),
            "resting_heart_rate": resting_hr,
            "sleep_hours": sleep_hours,
            "sleep_score": sleep_score,
        }
        if any(normalized[field] is not None for field in FIELDS):
            out.append(normalized)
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
                    "external_id": f"garmin:{d['date']}:{metric}",
                    "payload_hash": hashlib.sha256(json.dumps(
                        {"date": d["date"], "metric": metric, "value": d[field]},
                        sort_keys=True).encode()).hexdigest(),
                })
    return entries
