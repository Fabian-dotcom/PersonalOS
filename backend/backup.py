"""Datensicherung & Wiederherstellung (Release-Freeze-Punkt: Datensicherheit).

Backup: vollständiger JSON-Dump aller Tabellen + Registry-Version + Meta.
Wiederherstellung: validiert, transaktional – nichts halb restauriert.

Nutzung:
  python backend/backup.py backup  [pfad]
  python backend/backup.py restore [pfad]
"""
from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from database.models.models import (Checkin, ConflictLog, Correction, CustomMetric,
                                    Entry, Event, Goal, ImportHistory, Meal, Project,
                                    RecoveryEntry, SessionLocal, SleepRecord,
                                    SyncLog, Task, Transaction, TrainingSession, WorkoutPlan,
                                    init_db)

TABLES = [Entry, Checkin, TrainingSession, RecoveryEntry, SleepRecord, Meal,
          Event, Task, Transaction, Project, Goal, WorkoutPlan, CustomMetric,
          ImportHistory, Correction, ConflictLog, SyncLog]


def _row(cls):
    with SessionLocal() as s:
        return [{c.name: (getattr(r, c.name).isoformat() if isinstance(getattr(r, c.name), datetime) else getattr(r, c.name))
                 for c in r.__table__.columns} for r in s.query(cls).all()]


def _prepare() -> None:
    """init_db + Schema-Migrationen (revision-Spalte für bestehende DBs)."""
    init_db()
    try:
        from backend.services.sync import migrate_add_revision
        migrate_add_revision()
    except Exception:
        pass


def backup(path: str | None = None) -> str:
    _prepare()
    data = {"_meta": {"created_at": datetime.utcnow().isoformat(), "app": "PersonalOS",
                      "registry_version": _registry_version()}}
    for cls in (Entry, Checkin, TrainingSession, RecoveryEntry, SleepRecord, Meal,
                Event, Task, Transaction, Project, Goal, WorkoutPlan, CustomMetric,
                ImportHistory, Correction, ConflictLog, SyncLog):
        data[cls.__tablename__] = _row(cls)
    target = Path(path) if path else Path(f"backups/personalos_{datetime.now():%Y%m%d_%H%M%S}.json")
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    total = sum(len(v) for v in data.values() if isinstance(v, list))
    print(f"Backup: {target} ({total} Zeilen, Registry {data['_meta']['registry_version']})")
    return str(target)


def _registry_version() -> str:
    try:
        from backend.services.registry import load_registry
        return load_registry()["version"]
    except Exception:
        return "unknown"


def restore(path: str) -> None:
    """Transaktionale Wiederherstellung: DB wird geleert und in EINER
    Transaktion neu befüllt – kein halb restaurierter Zustand."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    _prepare()
    mapping = {cls.__tablename__: cls for cls in
               (Entry, Checkin, TrainingSession, RecoveryEntry, SleepRecord, Meal,
                Event, Task, Transaction, Project, Goal, WorkoutPlan, CustomMetric,
                ImportHistory, Correction, ConflictLog, SyncLog)}
    with SessionLocal() as s:
        for t in mapping.values():
            s.query(t).delete()
        from sqlalchemy import DateTime as SA_DateTime
        for name, cls in mapping.items():
            for row in data.get(name, []):
                row = {k: v for k, v in row.items() if hasattr(cls, k)}
                for k, v in list(row.items()):
                    if isinstance(cls.__table__.columns[k].type, SA_DateTime) and isinstance(v, str):
                        row[k] = datetime.fromisoformat(v)
                s.add(cls(**row))
        s.commit()
    print(f"Wiederhergestellt: {path} ({sum(len(v) for v in data.values() if isinstance(v, list))} Zeilen)")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "backup"
    if cmd == "backup":
        backup(sys.argv[2] if len(sys.argv) > 2 else None)
    elif cmd == "restore":
        restore(sys.argv[2] if len(sys.argv) > 2 else None)
    else:
        print("Nutzung: backup|restore [pfad]")
