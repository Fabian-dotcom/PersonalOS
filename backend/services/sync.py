"""Sync-Service v2: Revisionen, Push-ACK-Transaktionen, persistenter Konflikt-Log.

Offline-First-Vertrag mit der Mobile-App:
- Push-Batches werden als EINE Transaktion committed; die Antwort enthält
  pro Eintrag eine Bestätigung (ack). Erst dann darf die App die lokalen
  Queue-Einträge als synchronisiert markieren.
- Konflikte: last-write-wins NUR bei höherer Revision; jede Entscheidung
  wird in `conflict_log` geschrieben (überlebt Neustarts).
"""
from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel

from database.models.models import ConflictLog, Entry, SessionLocal, SyncLog, engine

router = APIRouter(prefix="/sync", tags=["sync"])

Base = None  # noqa: F811 – models importieren wir oben


class PushIn(BaseModel):
    client: str = "mobile"
    entries: list[dict]


def _json(v) -> str | None:
    if v is None or isinstance(v, str):
        return v
    import json
    return json.dumps(v)


def _upsert_entry(session, e: dict) -> dict:
    """Eintrag einfügen/aktualisieren. Liefert ack-Info inkl. Revision
    und optionalen Konflikt (wird vom Aufrufer protokolliert)."""
    value = _json(e.get("value"))
    incoming_rev = int(e.get("revision") or 1)
    row = session.get(Entry, e.get("id")) if e.get("id") else None
    if row:
        # Konflikt: Parallele Änderung eines anderen Geräts – niedrigere
        # Revision ODER gleiche Revision mit abweichendem Wert.
        if incoming_rev < row.revision or (
                incoming_rev == row.revision and row.value != value):
            return {"id": row.id, "revision": row.revision, "status": "conflict",
                    "winner": "server", "local_value": value, "server_value": row.value,
                    "local_revision": incoming_rev, "server_revision": row.revision,
                    "metric": e["metric"], "date": e["date"]}
        for k in ("category", "metric", "value", "unit", "status", "source", "confidence", "date"):
            if e.get(k) is not None:
                setattr(row, k, e[k] if k != "value" else value)
        row.revision = max(row.revision, incoming_rev) + 1
        row.updated_at = datetime.utcnow()
        return {"id": row.id, "revision": row.revision, "status": "updated"}

    # Idempotenz: identischer Eintrag ohne ID (metric+date+source+value)
    # → dedupliziert. Abweichender Wert ohne ID → neuer Eintrag (mehrfache
    # Erfassung pro Tag, z. B. 120 Wasser-Einträge).
    from sqlalchemy import select
    dup = session.scalars(select(Entry).where(
        Entry.metric == e["metric"], Entry.date == e["date"],
        Entry.source == e.get("source", "manual"), Entry.value == value)).first()
    if dup and not e.get("id"):
        dup.revision += 1
        dup.updated_at = datetime.utcnow()
        return {"id": dup.id, "revision": dup.revision, "status": "deduplicated"}

    row = Entry(
        id=e.get("id"), category=e["category"], metric=e["metric"], value=value,
        unit=e.get("unit", "text"), status=e.get("status", "recorded"),
        source=e.get("source", "manual"), confidence=e.get("confidence", "confirmed"),
        date=e["date"], revision=incoming_rev)
    session.add(row)
    session.flush()          # ID vergeben, noch vor commit → ack korrekt
    return {"id": row.id, "revision": row.revision, "status": "created"}


def _log_conflict(session, info: dict, client: str) -> None:
    if info.get("status") != "conflict":
        return
    session.add(ConflictLog(
        entry_id=info["id"], metric=info.get("metric", ""), date=datetime.utcnow().date().isoformat(),
        winner=info["winner"], local_value=info.get("local_value"),
        server_value=info.get("server_value"), local_revision=info.get("local_revision"),
        server_revision=info.get("server_revision"), client=client))


@router.post("/push")
def push(body: PushIn):
    """Push-Batch = EINE Transaktion. Antwort: ack pro Eintrag.
    Die App löscht ihre Queue-Einträge erst, wenn ihr eigener ack-Index
    bestätigt wurde (kein Datenverlust bei Verbindungsabbruch mitten im Push)."""
    acks: list[dict] = []
    conflicts: list[dict] = []
    with SessionLocal() as s:
        try:
            for e in body.entries:
                info = _upsert_entry(s, e)
                info["client_ref"] = e.get("_ref")        # App-seitige Queue-Position
                acks.append(info)
                _log_conflict(s, info, body.client)
                s.add(SyncLog(table_name="entries", row_id=info["id"], client=body.client))
            s.commit()                                    # alles oder nichts
        except Exception:
            s.rollback()
            raise
    return {"ok": True, "pushed": len(body.entries), "acks": acks, "conflicts": conflicts}


@router.get("/pull")
def pull(since: str | None = None, since_revision: int | None = None):
    """Pull seit `since` (ISO datetime) oder `since_revision` (Feld-Revision)."""
    from sqlalchemy import select
    q = select(Entry)
    if since:
        q = q.where(Entry.updated_at >= datetime.fromisoformat(since))
    if since_revision is not None:
        q = q.where(Entry.revision > since_revision)
    q = q.order_by(Entry.updated_at)
    with SessionLocal() as s:
        rows = s.scalars(q).all()
        out = []
        for r in rows:
            d = {c.name: getattr(r, c.name) for c in r.__table__.columns}
            for k in ("timestamp", "created_at", "updated_at"):
                if isinstance(d.get(k), datetime):
                    d[k] = d[k].isoformat()
            out.append(d)
    return {"entries": out, "server_time": datetime.utcnow().isoformat()}


@router.get("/conflicts")
def list_conflicts():
    """Persistenter Konflikt-Log – überlebt Neustarts, für Nachvollziehbarkeit."""
    with SessionLocal() as s:
        rows = s.query(ConflictLog).order_by(ConflictLog.resolved_at.desc()).all()
        return [{"id": r.id, "entry_id": r.entry_id, "metric": r.metric, "date": r.date,
                 "winner": r.winner, "local_value": r.local_value, "server_value": r.server_value,
                 "local_revision": r.local_revision, "server_revision": r.server_revision,
                 "client": r.client, "resolved_at": r.resolved_at.isoformat()} for r in rows]


def migrate_add_revision() -> None:
    """Migration v1→v2: revision-Spalte für bestehende DBs ergänzen."""
    import sqlite3
    with engine.connect() as conn:
        cols = [c[1] for c in conn.exec_driver_sql("PRAGMA table_info(entries)")]
        if "revision" not in cols:
            conn.exec_driver_sql("ALTER TABLE entries ADD COLUMN revision INTEGER NOT NULL DEFAULT 1")
            conn.commit()
