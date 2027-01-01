"""PersonalOS Backend – FastAPI Entry-Point (modularer Monolith)."""
import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # repo root

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from database.models.models import (Base, Checkin, CustomMetric, Entry, Event, Goal,
                                    Meal, Project, RecoveryEntry, SessionLocal,
                                    ShoppingItem, SleepRecord, Task, Transaction,
                                    TrainingSession, WorkoutPlan, engine, init_db)
from backend.services import athletic, registry, voice
from backend.integrations.garmin import validate_garmin_payload, daily_to_entries
from backend.services.sync import router as sync_router
from backend.services.analytics import router as analytics_router

app = FastAPI(title="PersonalOS API", version="2.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
app.include_router(sync_router)
app.include_router(analytics_router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "personalos", "version": "2.0.0"}


@app.on_event("startup")
def startup():
    init_db()


# ---------- Helpers ----------

def as_dict(r) -> dict:
    d = {c.name: getattr(r, c.name) for c in r.__table__.columns}
    for k, v in list(d.items()):
        if isinstance(v, datetime):
            d[k] = v.isoformat()
    for k in ("sets_json", "metrics_json", "exercises_json", "ingredients"):
        if isinstance(d.get(k), str):
            try:
                d[k.replace("_json", "")] = json.loads(d.pop(k))
            except json.JSONDecodeError:
                d.pop(k)
    return d


class EntryIn(BaseModel):
    category: str
    metric: str
    value: object | None = None
    unit: str = "text"
    status: str = "recorded"
    source: str = "manual"
    confidence: str = "confirmed"
    date: str | None = None
    id: str | None = None
    external_id: str | None = None
    activity_type: str | None = None
    duration: float | None = None
    distance: float | None = None
    imported_at: datetime | None = None
    payload_hash: str | None = None


class CheckinIn(BaseModel):
    date: str
    payload: dict = {}
    reflection_good: str | None = None
    reflection_better: str | None = None
    reflection_learned: str | None = None
    reflection_tomorrow: str | None = None


class TrainingIn(BaseModel):
    kind: str
    date: str
    duration: float
    distance: float | None = None
    rpe: int | None = None
    notes: str | None = None
    sets: list[dict] | None = None
    metrics: dict | None = None


class RecoveryIn(BaseModel):
    date: str
    sleep_hours: float | None = None
    sleep_quality: int | None = None
    fatigue: int | None = None
    soreness: int | None = None
    wellbeing: int | None = None
    notes: str | None = None


class TransactionIn(BaseModel):
    date: str
    kind: str                      # income | expense
    amount: float
    category: str | None = None
    note: str | None = None


class ProjectIn(BaseModel):
    title: str
    description: str | None = None
    status: str = "active"
    weekly_goal_hours: float = 0
    deadline: str | None = None


class GoalIn(BaseModel):
    title: str
    category: str = "goals"
    start_date: str
    target_date: str | None = None
    progress: float = 0
    measurable: str | None = None


# ---------- Data Registry ----------

@app.get("/registry")
def get_registry():
    reg = registry.load_registry()
    reg = {**reg, "metrics": registry.merged_metrics()}
    return reg


@app.get("/registry/validate")
def registry_check():
    errors = registry.validate_registry()
    return {"ok": not errors, "errors": errors,
            "metrics_count": len(registry.merged_metrics())}


@app.post("/registry/custom")
def add_custom_metric(definition: dict):
    ok, err = registry.register_custom_metric(definition)
    if not ok:
        raise HTTPException(422, err)
    return {"ok": True}


# ---------- Entries (Kern) ----------

@app.post("/entries")
def create_entry(e: EntryIn):
    # Registry-Pflicht: nur registrierte Metriken werden gespeichert
    ok, err, _meta = registry.validate_entry(e.category, e.metric, e.source, e.value, e.unit)
    if not ok:
        raise HTTPException(422, err)
    with SessionLocal() as s:
        row = Entry(
            id=e.id, category=e.category, metric=_meta["id"],
            value=json.dumps(e.value) if not isinstance(e.value, str) else e.value,
            unit=e.unit, status=e.status, source=e.source, confidence=e.confidence,
            date=e.date or datetime.now().date().isoformat(),
            external_id=e.external_id, activity_type=e.activity_type, duration=e.duration,
            distance=e.distance, imported_at=e.imported_at, payload_hash=e.payload_hash)
        s.add(row)
        s.commit()
        return as_dict(row)


@app.get("/entries")
def list_entries(date: str | None = None, category: str | None = None,
                 metric: str | None = None, source: str | None = None):
    from sqlalchemy import select
    q = select(Entry)
    if date:
        q = q.where(Entry.date == date)
    if category:
        q = q.where(Entry.category == category)
    if metric:
        q = q.where(Entry.metric == metric)
    if source:
        q = q.where(Entry.source == source)
    with SessionLocal() as s:
        return [as_dict(r) for r in s.scalars(q).all()]


@app.get("/stats/{metric}")
def stats(metric: str, from_: str, to: str):
    from sqlalchemy import func, select
    with SessionLocal() as s:
        rows = s.execute(
            select(Entry.date, func.avg(func.cast(Entry.value, __import__("sqlalchemy").Float)).label("v"))
            .where(Entry.metric == metric, Entry.date >= from_, Entry.date <= to,
                   Entry.status == "recorded", Entry.value.isnot(None))
            .group_by(Entry.date).order_by(Entry.date)).all()
    return [{"date": d, "value": v} for d, v in rows]


# ---------- Check-ins / Journal ----------

@app.post("/checkins")
def save_checkin(c: CheckinIn):
    with SessionLocal() as s:
        row = s.query(Checkin).filter_by(date=c.date).first()
        payload = json.dumps(c.payload)
        if row:
            for f in ("payload", "reflection_good", "reflection_better",
                      "reflection_learned", "reflection_tomorrow"):
                setattr(row, f, payload if f == "payload" else getattr(c, f))
        else:
            row = Checkin(date=c.date, payload=payload, reflection_good=c.reflection_good,
                          reflection_better=c.reflection_better,
                          reflection_learned=c.reflection_learned,
                          reflection_tomorrow=c.reflection_tomorrow)
            s.add(row)
        for cat, entries in c.payload.items():
            for e in entries:
                try:
                    create_entry(EntryIn(**{**e, "category": e.get("category", cat)}))
                except Exception:
                    pass
        s.commit()
        return {"ok": True}


@app.get("/checkins/{day}")
def get_checkin(day: str):
    with SessionLocal() as s:
        row = s.query(Checkin).filter_by(date=day).first()
        if not row:
            return None
        d = as_dict(row)
        d["payload"] = json.loads(d["payload"])
        return d


@app.post("/voice/parse")
def voice_parse(body: dict):
    return voice.parse(body.get("text") or "")


# ---------- AthleticOS ----------

@app.post("/trainings")
def add_training(t: TrainingIn):
    with SessionLocal() as s:
        row = TrainingSession(kind=t.kind, date=t.date, duration=t.duration,
                              distance=t.distance, rpe=t.rpe, notes=t.notes,
                              sets_json=json.dumps(t.sets) if t.sets else None,
                              metrics_json=json.dumps(t.metrics) if t.metrics else None)
        s.add(row)
        s.commit()
        return as_dict(row)


@app.get("/trainings")
def list_trainings(date: str | None = None):
    from sqlalchemy import select
    q = select(TrainingSession).order_by(TrainingSession.date.desc())
    if date:
        q = q.where(TrainingSession.date == date)
    with SessionLocal() as s:
        return [as_dict(r) for r in s.scalars(q).all()]


@app.post("/recovery")
def save_recovery(r: RecoveryIn):
    with SessionLocal() as s:
        row = s.query(RecoveryEntry).filter_by(date=r.date).first()
        if row:
            for k, v in r.model_dump().items():
                setattr(row, k, v)
        else:
            row = RecoveryEntry(**r.model_dump())
            s.add(row)
        s.commit()
    return recovery_for(r.date)


@app.get("/recovery/{day}")
def recovery_for(day: str):
    """AthletOS-Formel: Recovery-Score aus Check-in + letzten Trainings."""
    with SessionLocal() as s:
        entry = s.query(RecoveryEntry).filter_by(date=day).first()
        recent = s.query(TrainingSession).order_by(TrainingSession.date.desc()).limit(10).all()
    return athletic.compute_recovery(
        as_dict(entry) if entry else None,
        [as_dict(t) for t in recent])


@app.post("/workout_plans")
def add_plan(p: dict):
    with SessionLocal() as s:
        row = WorkoutPlan(title=p["title"], focus=p.get("focus"),
                          day_of_week=p.get("day_of_week"),
                          exercises_json=json.dumps(p.get("exercises", [])))
        s.add(row)
        s.commit()
        return as_dict(row)


@app.get("/workout_plans")
def list_plans():
    from sqlalchemy import select
    with SessionLocal() as s:
        return [as_dict(r) for r in s.scalars(select(WorkoutPlan)).all()]


# ---------- HealthOS ----------

@app.post("/imports/garmin")
def garmin_import(payload: dict):
    """End-to-End-Garmin-Import (Phase: Garmin-Integration).

    - Validiert den Payload (alle bekannten Garmin-Feld-Aliasse)
    - ordnet jeden Wert einer Registry-Metrik zu (nicht zuordenbare → skipped)
    - idempotent: Wiederholung erzeugt KEINE Duplikate, korrigierte Werte
      landen nachvollziehbar in corrections
    - schreibt die Import-Historie (auch bei Fehlern)
    - jeder Entry erhält source='garmin' + Importreferenz
    """
    from backend.services.import_service import run_import
    try:
        return run_import(payload)
    except ValueError as ex:
        raise HTTPException(400, str(ex))


@app.post("/imports/strava")
def import_strava(payload: dict):
    from backend.services.strava_import import run_strava_import
    try:
        return run_strava_import(payload)
    except ValueError as ex:
        raise HTTPException(400, str(ex))


@app.get("/imports/history")
def import_history(source: str | None = None):
    """Nachvollziehbare Importhistorie (auch fehlgeschlagene Importe)."""
    from sqlalchemy import select
    from database.models.models import ImportHistory
    q = select(ImportHistory).order_by(ImportHistory.imported_at.desc()).limit(100)
    if source:
        q = q.where(ImportHistory.source == source)
    with SessionLocal() as s:
        return [{"id": r.id, "source": r.source, "imported_at": r.imported_at.isoformat(),
                 "entries_count": r.entries_count, "errors": r.errors} for r in s.scalars(q)]


@app.post("/imports/{import_id}/retry")
def retry_import(import_id: int):
    """Fehlerhaften Import wiederholen – idempotent, keine Duplikate.
    Der ursprüngliche Payload wird aus der Historie nicht erneut gesendet;
    der Client wiederholt denselben Batch über /imports/garmin (idempotent)."""
    from sqlalchemy import select
    from database.models.models import ImportHistory
    with SessionLocal() as s:
        rec = s.get(ImportHistory, import_id)
        if not rec:
            raise HTTPException(404, "Import nicht gefunden")
        return {"ok": True, "note": "Client wiederholt denselben Batch über POST /imports/garmin",
                "original": {"id": rec.id, "source": rec.source,
                             "entries_count": rec.entries_count, "errors": rec.errors}}


@app.get("/corrections")
def list_corrections(entry_id: str | None = None):
    """Nachvollziehbare Korrekturen (niemals stilles Überschreiben)."""
    from sqlalchemy import select
    from database.models.models import Correction
    q = select(Correction).order_by(Correction.corrected_at.desc()).limit(100)
    if entry_id:
        q = q.where(Correction.entry_id == entry_id)
    with SessionLocal() as s:
        return [{"id": r.id, "entry_id": r.entry_id, "old_value": r.old_value,
                 "new_value": r.new_value, "reason": r.reason,
                 "corrected_at": r.corrected_at.isoformat()} for r in s.scalars(q)]


@app.post("/garmin/import")
def garmin_import_legacy(payload: dict):
    """Legacy-Endpunkt (Kompatibilität für bestehende Clients): delegiert an
    den neuen Import-Service (Deduplizierung + Historie inklusive)."""
    from backend.services.import_service import run_import
    try:
        return run_import(payload)
    except ValueError as ex:
        raise HTTPException(400, str(ex))


@app.post("/sleep")
def upsert_sleep(r: dict):
    with SessionLocal() as s:
        row = s.query(SleepRecord).filter_by(date=r["date"]).first()
        if row:
            for k, v in r.items():
                if hasattr(row, k):
                    setattr(row, k, v)
        else:
            row = SleepRecord(date=r["date"], bed_time=r.get("bed_time"),
                              wake_time=r.get("wake_time"),
                              quality_subj=r.get("quality_subj"),
                              garmin_score=r.get("garmin_score"))
            s.add(row)
        s.commit()
        return as_dict(row)


# ---------- CalendarOS ----------

@app.get("/events")
def list_events():
    from sqlalchemy import select
    with SessionLocal() as s:
        return [as_dict(r) for r in s.scalars(select(Event)).all()]


@app.post("/events")
def add_event(e: dict):
    with SessionLocal() as s:
        row = Event(**{k: v for k, v in e.items() if hasattr(Event, k)})
        s.add(row)
        s.commit()
        return as_dict(row)


# ---------- FinanceOS ----------

@app.post("/transactions")
def add_transaction(t: TransactionIn):
    with SessionLocal() as s:
        row = Transaction(**t.model_dump())
        s.add(row)
        s.commit()
        return as_dict(row)


@app.get("/transactions/summary")
def finance_summary():
    with SessionLocal() as s:
        rows = s.query(Transaction).all()
    income = sum(t.amount for t in rows if t.kind == "income")
    expense = sum(t.amount for t in rows if t.kind == "expense")
    return {"income": income, "expense": expense, "balance": income - expense, "count": len(rows)}


# ---------- ProjectOS ----------

@app.get("/projects")
def list_projects():
    from sqlalchemy import select
    with SessionLocal() as s:
        return [as_dict(r) for r in s.scalars(select(Project)).all()]


@app.post("/projects")
def add_project(p: ProjectIn):
    with SessionLocal() as s:
        row = Project(**p.model_dump())
        s.add(row)
        s.commit()
        return as_dict(row)


@app.post("/goals")
def add_goal(g: GoalIn):
    with SessionLocal() as s:
        row = Goal(**g.model_dump())
        s.add(row)
        s.commit()
        return as_dict(row)


@app.get("/goals")
def list_goals():
    from sqlalchemy import select
    with SessionLocal() as s:
        return [as_dict(r) for r in s.scalars(select(Goal)).all()]


@app.get("/export")
def export_all():
    out = {}
    with SessionLocal() as s:
        for cls in (Entry, Checkin, TrainingSession, RecoveryEntry, SleepRecord,
                    Meal, Event, Task, Transaction, Project, Goal, WorkoutPlan):
            try:
                out[cls.__tablename__] = [as_dict(r) for r in s.query(cls).all()]
            except Exception as ex:            # Tabelle evtl. noch nicht migriert
                out[cls.__tablename__] = {"error": str(ex)}
    return out
