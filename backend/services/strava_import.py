"""Idempotent import for historical Strava activity exports."""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone

from sqlalchemy import select

from backend.services import registry
from database.models.models import Correction, Entry, ImportHistory, SessionLocal, SyncLog


def _parse_start(value: object) -> tuple[datetime, str] | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    date = value[:10]
    if len(date) != 10 or date[4] != "-" or date[7] != "-":
        return None
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(timezone.utc).replace(tzinfo=None)
    return parsed, date


def run_strava_import(payload: dict, client: str = "strava-file-import") -> dict:
    activities = payload.get("activities") if isinstance(payload, dict) else None
    if not isinstance(activities, list):
        raise ValueError('Kein "activities"-Array gefunden.')

    record = ImportHistory(source="strava", entries_count=0)
    imported = duplicates = corrected = 0
    skipped: list[dict] = []
    with SessionLocal() as session:
        session.add(record)
        session.flush()
        for activity in activities:
            if not isinstance(activity, dict):
                skipped.append({"reason": "Ungültiger Aktivitätseintrag"})
                continue
            start = _parse_start(activity.get("start_time"))
            activity_type = str(activity.get("activity_type") or "Training").strip()[:80]
            external_id = str(activity.get("external_id") or "").strip()[:120]
            try:
                duration = float(activity.get("duration"))
                distance_raw = activity.get("distance")
                distance = None if distance_raw in (None, "") else float(distance_raw)
            except (TypeError, ValueError):
                start = None
                duration, distance = 0, None
            if start is None or not external_id or not activity_type or not (0 < duration <= 24 * 60) or (distance is not None and not 0 <= distance <= 2000):
                skipped.append({"external_id": external_id or None, "reason": "Ungültige Zeit, Dauer, Distanz oder Aktivitäts-ID"})
                continue
            start_time, date = start
            content = {"external_id": external_id, "start_time": start_time.isoformat(), "activity_type": activity_type, "duration": duration, "distance": distance}
            payload_hash = str(activity.get("payload_hash") or hashlib.sha256(json.dumps(content, sort_keys=True).encode()).hexdigest())
            ok, error, metric = registry.validate_entry("fitness", "workout_minutes", "strava", duration, "min")
            if not ok or metric is None:
                skipped.append({"external_id": external_id, "reason": error})
                continue

            row = session.scalars(select(Entry).where(Entry.source == "strava", Entry.external_id == external_id)).first()
            if row is not None:
                if row.payload_hash == payload_hash:
                    duplicates += 1
                    continue
                session.add(Correction(entry_id=row.id, old_value=row.value, new_value=str(duration), reason="strava-archive-import: updated activity"))
                row.date, row.timestamp = date, start_time
                row.value, row.duration, row.distance = str(duration), duration, distance
                row.activity_type, row.payload_hash = activity_type, payload_hash
                now = datetime.now(timezone.utc).replace(tzinfo=None)
                row.imported_at, row.updated_at = now, now
                row.revision += 1
                corrected += 1
                session.add(SyncLog(table_name="entries", row_id=row.id, client=client))
                continue

            row = Entry(
                category="fitness", metric=metric["id"], value=str(duration), unit="min",
                status="recorded", source="strava", confidence="confirmed", date=date,
                timestamp=start_time, external_id=external_id, activity_type=activity_type,
                duration=duration, distance=distance,
                imported_at=datetime.now(timezone.utc).replace(tzinfo=None), payload_hash=payload_hash,
            )
            session.add(row)
            session.flush()
            session.add(SyncLog(table_name="entries", row_id=row.id, client=client))
            imported += 1

        record.entries_count = imported + corrected
        if skipped:
            record.errors = json.dumps(skipped, ensure_ascii=False)
        session.commit()
        return {"ok": True, "imported": imported, "duplicates": duplicates, "corrected": corrected, "skipped": skipped, "import_id": record.id}
