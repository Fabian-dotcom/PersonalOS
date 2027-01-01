from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.services import strava_import
from database.models.models import Base, Correction, Entry


def test_strava_import_is_idempotent_and_updates_activity(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, expire_on_commit=False)
    monkeypatch.setattr(strava_import, "SessionLocal", sessions)
    activity = {
        "external_id": "strava:12345",
        "start_time": "2026-12-30T19:30:00+01:00",
        "activity_type": "Run",
        "duration": 42.5,
        "distance": 8.2,
        "payload_hash": "payload-v1",
    }

    first = strava_import.run_strava_import({"activities": [activity]})
    assert first["imported"] == 1 and first["duplicates"] == 0
    duplicate = strava_import.run_strava_import({"activities": [activity]})
    assert duplicate["imported"] == 0 and duplicate["duplicates"] == 1

    revised = {**activity, "duration": 43, "payload_hash": "payload-v2"}
    corrected = strava_import.run_strava_import({"activities": [revised]})
    assert corrected["corrected"] == 1
    with sessions() as session:
        row = session.scalars(select(Entry).where(Entry.external_id == "strava:12345")).one()
        assert row.date == "2026-12-30"
        assert row.source == "strava" and row.activity_type == "Run"
        assert row.duration == 43 and row.distance == 8.2 and row.payload_hash == "payload-v2"
        assert session.query(Correction).count() == 1
    engine.dispose()
