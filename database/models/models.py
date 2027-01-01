"""
PersonalOS – Datenbankmodelle (SQLAlchemy).
SQLite für Entwicklung, PostgreSQL-ready (nur Verbindungsstring ändern).
"""
import os
import uuid
from datetime import datetime

from sqlalchemy import (String, Integer, Float, Boolean, Text, DateTime, ForeignKey,
                        create_engine, select)
from sqlalchemy.orm import (DeclarativeBase, Mapped, mapped_column, relationship,
                            sessionmaker)

DB_PATH = os.environ.get("LIFEOS_DB", os.path.join(os.path.dirname(__file__), "..", "server", "data", "lifeos.db"))
os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
engine = create_engine(f"sqlite:///{DB_PATH}", echo=False)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def uid() -> str:
    return str(uuid.uuid4())


def now() -> datetime:
    return datetime.utcnow()


class Base(DeclarativeBase):
    pass


# ---------- Core ----------

class User(Base):
    """Einzelbenutzer-System (Familie später möglich)."""
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(80))
    email: Mapped[str | None] = mapped_column(String(120), unique=True, nullable=True)
    password_hash: Mapped[str | None] = mapped_column(String(200), nullable=True)
    settings_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Entry(Base):
    """Universeller Datensatz: jede Messung aus jeder Quelle (LifeOS-Kernschema).

    revision: monoton steigende Versionsnummer pro Eintrag – Grundlage für
    Konflikterkennung (last-write-wins nur bei höherer Revision, überschreibt
    nie unbemerkt parallele Änderungen anderer Geräte).
    """
    __tablename__ = "entries"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    category: Mapped[str] = mapped_column(String(40), index=True)
    metric: Mapped[str] = mapped_column(String(60), index=True)
    value: Mapped[str | None] = mapped_column(Text, nullable=True)   # JSON
    unit: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), default="recorded")
    source: Mapped[str] = mapped_column(String(20), default="manual")
    confidence: Mapped[str] = mapped_column(String(20), default="confirmed")
    date: Mapped[str] = mapped_column(String(10), index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=now)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)
    revision: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    external_id: Mapped[str | None] = mapped_column(String(120), nullable=True, index=True)
    activity_type: Mapped[str | None] = mapped_column(String(80), nullable=True)
    duration: Mapped[float | None] = mapped_column(Float, nullable=True)
    distance: Mapped[float | None] = mapped_column(Float, nullable=True)
    imported_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    payload_hash: Mapped[str | None] = mapped_column(String(80), nullable=True)


class Checkin(Base):
    __tablename__ = "checkins"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    date: Mapped[str] = mapped_column(String(10), unique=True, index=True)
    payload: Mapped[str] = mapped_column(Text, default="{}")
    reflection_good: Mapped[str | None] = mapped_column(Text, nullable=True)
    reflection_better: Mapped[str | None] = mapped_column(Text, nullable=True)
    reflection_learned: Mapped[str | None] = mapped_column(Text, nullable=True)
    reflection_tomorrow: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)


# ---------- AthleticOS (aus Referenz übernommen) ----------

class Event(Base):
    """Aus AthletOS `AppEvent`: flexibel/fest, Repeat, Priorität."""
    __tablename__ = "events"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    start: Mapped[str] = mapped_column(String(25))
    end: Mapped[str] = mapped_column(String(25))
    category: Mapped[str] = mapped_column(String(20), default="other")
    priority: Mapped[str] = mapped_column(String(10), default="normal")
    flexible: Mapped[bool] = mapped_column(Boolean, default=True)
    repeat: Mapped[str] = mapped_column(String(10), default="none")
    location: Mapped[str | None] = mapped_column(String(200), nullable=True)
    done: Mapped[bool] = mapped_column(Boolean, default=False)


class Task(Base):
    __tablename__ = "tasks"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(20), default="other")
    priority: Mapped[str] = mapped_column(String(10), default="normal")
    due: Mapped[str | None] = mapped_column(String(10), nullable=True)
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class TrainingSession(Base):
    """Aus AthletOS: kind, duration, distance, rpe, sets, metrics."""
    __tablename__ = "trainings"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    kind: Mapped[str] = mapped_column(String(20))            # run|strength|rowing|sprint
    date: Mapped[str] = mapped_column(String(10), index=True)
    duration: Mapped[float] = mapped_column(Float)           # Minuten
    distance: Mapped[float | None] = mapped_column(Float, nullable=True)
    rpe: Mapped[int | None] = mapped_column(Integer, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    sets_json: Mapped[str | None] = mapped_column(Text, nullable=True)    # [{exercise,weight,reps}]
    metrics_json: Mapped[str | None] = mapped_column(Text, nullable=True) # {"5km": sek, ...}


class WorkoutPlan(Base):
    __tablename__ = "workout_plans"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    focus: Mapped[str | None] = mapped_column(String(80), nullable=True)
    day_of_week: Mapped[int | None] = mapped_column(Integer, nullable=True)
    exercises_json: Mapped[str] = mapped_column(Text, default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class RecoveryEntry(Base):
    """Aus AthletOS Recovery Center."""
    __tablename__ = "recovery"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    date: Mapped[str] = mapped_column(String(10), unique=True)
    sleep_hours: Mapped[float | None] = mapped_column(Float, nullable=True)
    sleep_quality: Mapped[int | None] = mapped_column(Integer, nullable=True)
    fatigue: Mapped[int | None] = mapped_column(Integer, nullable=True)
    soreness: Mapped[int | None] = mapped_column(Integer, nullable=True)
    wellbeing: Mapped[int | None] = mapped_column(Integer, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


# ---------- HealthOS / Nutrition ----------

class SleepRecord(Base):
    __tablename__ = "sleep"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    date: Mapped[str] = mapped_column(String(10), unique=True, index=True)
    bed_time: Mapped[str | None] = mapped_column(String(5), nullable=True)
    wake_time: Mapped[str | None] = mapped_column(String(5), nullable=True)
    quality_subj: Mapped[int | None] = mapped_column(Integer, nullable=True)   # 1–5 subjektiv
    garmin_score: Mapped[int | None] = mapped_column(Integer, nullable=True)   # 0–100 objektiv
    at_home: Mapped[bool] = mapped_column(Boolean, default=True)
    own_bed: Mapped[bool] = mapped_column(Boolean, default=True)


class Meal(Base):
    __tablename__ = "meals"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    date: Mapped[str] = mapped_column(String(10), index=True)
    slot: Mapped[str] = mapped_column(String(10))               # breakfast|lunch|dinner|snack
    time: Mapped[str | None] = mapped_column(String(5), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    calories: Mapped[int | None] = mapped_column(Integer, nullable=True)


class Recipe(Base):
    __tablename__ = "recipes"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    title: Mapped[str] = mapped_column(String(200))
    ingredients: Mapped[str] = mapped_column(Text, default="[]")
    steps: Mapped[str | None] = mapped_column(Text, nullable=True)
    slot: Mapped[str] = mapped_column(String(10), default="any")
    servings: Mapped[int | None] = mapped_column(Integer, nullable=True)


class ShoppingItem(Base):
    __tablename__ = "shopping"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    title: Mapped[str] = mapped_column(String(200))
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    recipe_id: Mapped[str | None] = mapped_column(String(36), nullable=True)


# ---------- CalendarOS ----------

class SchoolSubject(Base):
    """Stundenplan aus AthletOS."""
    __tablename__ = "subjects"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(80))
    day: Mapped[int] = mapped_column(Integer)                  # 0=So..6=Sa
    start: Mapped[str] = mapped_column(String(5))
    end: Mapped[str] = mapped_column(String(5))
    room: Mapped[str | None] = mapped_column(String(40), nullable=True)


# ---------- FinanceOS ----------

class Transaction(Base):
    __tablename__ = "transactions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    date: Mapped[str] = mapped_column(String(10), index=True)
    kind: Mapped[str] = mapped_column(String(10))              # income|expense
    amount: Mapped[float] = mapped_column(Float)
    category: Mapped[str | None] = mapped_column(String(60), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


# ---------- ProjectOS ----------

class Project(Base):
    __tablename__ = "projects"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    color: Mapped[str] = mapped_column(String(9), default="#7c6cf0")
    weekly_goal_hours: Mapped[float] = mapped_column(Float, default=0)
    deadline: Mapped[str | None] = mapped_column(String(10), nullable=True)
    status: Mapped[str] = mapped_column(String(10), default="active")   # active|paused|done
    minutes_spent: Mapped[float] = mapped_column(Float, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Goal(Base):
    __tablename__ = "goals"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(40), default="goals")
    start_date: Mapped[str] = mapped_column(String(10))
    target_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    status: Mapped[str] = mapped_column(String(10), default="active")
    progress: Mapped[float] = mapped_column(Float, default=0)
    measurable: Mapped[str | None] = mapped_column(Text, nullable=True)
    result: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


# ---------- Sync ----------

class CustomMetric(Base):
    """Benutzerdefinierte Tracking-Metriken (Registry-Erweiterung zur Laufzeit)."""
    __tablename__ = "custom_metrics"
    id: Mapped[str] = mapped_column(String(60), primary_key=True)
    definition_json: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class ImportHistory(Base):
    """Nachvollziehbare Importhistorie: jeder Garmin/Phone/PC-Import wird geloggt."""
    __tablename__ = "import_history"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    source: Mapped[str] = mapped_column(String(40))          # garmin, phone, pc_timer...
    imported_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    entries_count: Mapped[int] = mapped_column(Integer, default=0)
    date_from: Mapped[str | None] = mapped_column(String(10), nullable=True)
    date_to: Mapped[str | None] = mapped_column(String(10), nullable=True)
    errors: Mapped[str | None] = mapped_column(Text, nullable=True)


class Correction(Base):
    """Korrekturen: falsche Werte werden NIE überschrieben, sondern korrigiert –
    alter Wert bleibt nachvollziehbar (Datenqualität + Jahresauswertung)."""
    __tablename__ = "corrections"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    entry_id: Mapped[str] = mapped_column(String(36), index=True)
    old_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    new_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    corrected_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Period(Base):
    """Zeiträume (Schuljahre, Urlaub, Krankheit) für periodenbezogene Analysen."""
    __tablename__ = "periods"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(80))
    kind: Mapped[str] = mapped_column(String(30), default="custom")  # school_year, holiday, illness...
    date_from: Mapped[str] = mapped_column(String(10))
    date_to: Mapped[str] = mapped_column(String(10))
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class ConflictLog(Base):
    """Persistenter Konflikt-Log – überlebt Neustarts und Gerätewechsel.

    Wird für jede übersprungene Server-Änderung (lokale ungesendete Änderung
    hat gewonnen) und jede last-write-wins-Entscheidung geschrieben, damit
    Konflikte später nachvollziehbar bleiben.
    """
    __tablename__ = "conflict_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    entry_id: Mapped[str] = mapped_column(String(36), index=True)
    metric: Mapped[str] = mapped_column(String(60))
    date: Mapped[str] = mapped_column(String(10))
    winner: Mapped[str] = mapped_column(String(10))       # local | server
    local_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    server_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    local_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    server_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    client: Mapped[str | None] = mapped_column(String(80), nullable=True)
    resolved_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class SyncLog(Base):
    """Sync-Service: welche Rows wurden von welchem Client geändert?"""
    __tablename__ = "sync_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_name: Mapped[str] = mapped_column(String(40))
    row_id: Mapped[str] = mapped_column(String(36))
    changed_at: Mapped[datetime] = mapped_column(DateTime, default=now, index=True)
    client: Mapped[str | None] = mapped_column(String(80), nullable=True)


def init_db():
    Base.metadata.create_all(engine)
    # create_all does not add columns to existing SQLite databases.
    from sqlalchemy import inspect, text
    inspector = inspect(engine)
    if "entries" in inspector.get_table_names():
        existing = {column["name"] for column in inspector.get_columns("entries")}
        additions = {
            "external_id": "VARCHAR(120)",
            "activity_type": "VARCHAR(80)",
            "duration": "FLOAT",
            "distance": "FLOAT",
            "imported_at": "DATETIME",
            "payload_hash": "VARCHAR(80)",
        }
        with engine.begin() as connection:
            for name, sql_type in additions.items():
                if name not in existing:
                    connection.execute(text(f"ALTER TABLE entries ADD COLUMN {name} {sql_type}"))


if __name__ == "__main__":
    init_db()
    print("DB initialisiert:", DB_PATH)
