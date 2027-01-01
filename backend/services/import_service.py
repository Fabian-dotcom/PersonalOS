"""Import-Service (Phase: Garmin End-to-End).

Verantwortlichkeiten (Meilenstein-Anforderungen):
1. Registry-Zuordnung: jeder importierte Wert wird gegen die Data Registry
   validiert (Metrik existiert, Quelle erlaubt) – nicht zuordnbare Werte
   werden übersprungen und im Import protokolliert.
2. Deduplizierung: identischer Import (gleiche Quelle + Tag + Metrik + Wert)
   erzeugt KEIN zweites Row; aktualisierter Wert vom selben Tag wird als
   Korrektur behandelt (siehe corrections), nicht still überschrieben.
3. Importhistorie: jeder Batch-Versuch wird in import_history gespeichert
   (auch fehlgeschlagene) – nachvollziehbar, mit Fehlermeldung.
4. Retry ohne Duplikate: der Import ist idempotent – derselbe Batch kann
   beliebig oft wiederholt werden.
5. Quelle & Importreferenz: jeder Entry erhält source='garmin' und die
   import_id – manuelle und automatische Werte bleiben unterscheidbar.
6. Zeitzonen: Garmin liefert Datumsangaben (ISO date, geräteseitig lokal).
   Wir speichern das Datum 1:1 als lokalen Tag (YYYY-MM-DD) und den
   Zeitstempel in UTC – keine Mischung von Zeitzonen im Value.
"""
from __future__ import annotations

import json
from datetime import datetime

from sqlalchemy import select

from database.models.models import (Correction, Entry, ImportHistory,
                                    SessionLocal, SyncLog)
from backend.integrations.garmin import daily_to_entries, validate_garmin_payload
from backend.services import registry


def run_import(payload: dict, client: str = "garmin-import") -> dict:
    """Garmin-Batch-Import: validieren → Registry-Zuordnung → idempotent schreiben.

    Rückgabe: Zusammenfassung mit acks, skips (Registry/Duplikate) und import_id.
    Wirft ValueError bei invalidem Payload (Import-Historie wird trotzdem geschrieben).
    """
    ok, err, daily = validate_garmin_payload(payload)
    record = ImportHistory(source="garmin", entries_count=0, errors=None)
    with SessionLocal() as s:
        s.add(record)
        s.flush()
        if not ok:
            record.errors = err
            s.commit()
            raise ValueError(err)

        entries = daily_to_entries(daily)
        acks: list[dict] = []
        skipped: list[dict] = []

        for e in entries:
            # 1) Registry-Zuordnung (Pflicht)
            valid, verr, _meta = registry.validate_entry(
                e["category"], e["metric"], e["source"], e["value"], e["unit"])
            if not valid:
                skipped.append({**e, "reason": verr})
                continue

            # 2) Idempotenz: gleiches (source, date, metric) → bestehenden Row pflegen
            row = s.scalars(select(Entry).where(
                Entry.source == e["source"], Entry.date == e["date"],
                Entry.metric == e["metric"])).first()
            if row:
                if str(row.value) == str(e["value"]):
                    acks.append({"id": row.id, "metric": e["metric"], "date": e["date"],
                                 "status": "duplicate", "import_id": record.id})
                    continue
                # 3) Aktualisierter Wert: Korrektur protokollieren, nicht still überschreiben
                s.add(Correction(entry_id=row.id, old_value=row.value,
                                 new_value=str(e["value"]), reason=f"garmin-import {record.id}"))
                row.value = str(e["value"])
                row.revision += 1
                row.updated_at = datetime.utcnow()
                row.imported_at = datetime.utcnow()
                row.payload_hash = e.get("payload_hash")
                acks.append({"id": row.id, "metric": e["metric"], "date": e["date"],
                             "status": "corrected", "import_id": record.id})
                continue

            # 4) Neu anlegen, mit Importreferenz
            row = Entry(
                category=e["category"], metric=e["metric"], value=str(e["value"]),
                unit=e["unit"], status="recorded", source="garmin",
                confidence="confirmed", date=e["date"], revision=1,
                external_id=e.get("external_id"), imported_at=datetime.utcnow(),
                payload_hash=e.get("payload_hash"))
            s.add(row)
            s.flush()
            acks.append({"id": row.id, "metric": e["metric"], "date": e["date"],
                         "status": "created", "import_id": record.id})
            s.add(SyncLog(table_name="entries", row_id=row.id, client=client))

        record.entries_count = len(acks)
        if skipped:
            record.errors = json.dumps(skipped)
        s.commit()
        return {
            "import_id": record.id,
            "ok": True,
            "imported": len([a for a in acks if a["status"] == "created"]),
            "duplicates": len([a for a in acks if a["status"] == "duplicate"]),
            "corrected": len([a for a in acks if a["status"] == "corrected"]),
            "skipped": skipped,
            "acks": acks,
        }
