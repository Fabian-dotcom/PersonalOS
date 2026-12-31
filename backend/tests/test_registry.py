"""Phase 4 – Data Registry Tests:
Registry-Integrität, Entry-Validierung (Registry-Pflicht), Custom Metrics,
Abdeckung aller 15 Kategorien vor Jahresstart (keine Tracking-Lücken)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from backend.services import registry


def test_registry_integrity():
    errors = registry.validate_registry()
    assert not errors, f"Registry-Fehler: {errors}"


def test_all_15_categories():
    reg = registry.load_registry()
    cats = {m["category"] for m in reg["metrics"]}
    expected = set(reg["categories"].keys())
    missing = expected - cats
    assert not missing, f"Kategorien ohne Variablen: {missing}"
    assert len(expected) == 15, f"Erwartet 15 Kategorien, gefunden {len(expected)}"


def test_entry_validation_accepts_valid():
    ok, err, meta = registry.validate_entry("mood", "mood", "manual", 4, "scale_1_5")
    assert ok and err is None and meta["priority"] == "core"


def test_entry_validation_rejects_unknown():
    ok, err, _ = registry.validate_entry("mood", "unbekannte_metrik", "manual")
    assert not ok and "nicht in der Data Registry" in err


def test_entry_validation_rejects_wrong_source():
    # Garmin ist für steps erlaubt, aber z. B. 'habschi' nicht
    ok, err, _ = registry.validate_entry("health", "steps", "nicht_existierende_quelle")
    assert not ok and "Quelle" in err


def test_entry_validation_rejects_wrong_category():
    ok, err, _ = registry.validate_entry("finance", "mood", "manual")
    assert not ok and "Kategorie" in err


def test_garmin_future_source_registered():
    """Keine nachträglichen Lücken: Garmin-Metriken sind JETZT registriert
    (priority later), auch wenn die Uhr erst im März kommt."""
    ok, err, meta = registry.validate_entry("health", "resting_hr", "garmin", 52, "bpm")
    assert ok and meta["priority"] == "later"
    ok2, _, meta2 = registry.validate_entry("sleep", "garmin_sleep_score", "garmin", 88, "count")
    assert ok2 and meta2["priority"] == "later"


def test_core_checkin_metrics_all_manual():
    """Daily simplicity (G10): alle core-Metriken des Check-ins sind manuell erfassbar."""
    reg = registry.load_registry()
    core = [m for m in reg["metrics"] if m["priority"] == "core"]
    assert len(core) >= 30, f"Zu wenige core-Metriken: {len(core)}"
    no_manual = [m["id"] for m in core if "manual" not in m["sources"]]
    assert not no_manual, f"core-Metriken ohne manuelle Erfassung: {no_manual}"


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn()
            print(f"  OK {name}")
    reg = registry.load_registry()
    print(f"REGISTRY OK: {len(reg['metrics'])} Metriken, "
          f"{len(reg['categories'])} Kategorien, "
          f"{len([m for m in reg['metrics'] if m['priority'] == 'core'])} core")
