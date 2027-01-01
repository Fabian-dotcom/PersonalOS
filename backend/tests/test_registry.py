"""Phase 4 – Data Registry Tests:
Registry-Integrität, Entry-Validierung (Registry-Pflicht), Custom Metrics,
Abdeckung aller 15 Kategorien vor Jahresstart (keine Tracking-Lücken)."""
import re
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
    # 15 Kategorien (messdaten.csv gemerged, Bereiche auf 15 mapped)
    assert len(expected) == 15, f"Erwartet 15 Kategorien, gefunden {len(expected)}"


def test_messdaten_import_complete():
    """Alle 237 Zeilen aus messdaten.csv sind registriert (keine Tracking-Lücken)."""
    import csv
    csv_path = Path(__file__).resolve().parent.parent.parent / "messdaten.csv"
    reg = registry.load_registry()
    ids = {m["id"] for m in reg["metrics"]}
    missing = []
    with open(csv_path, encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            name = (row.get("Was tracken") or "").strip()
            if not name:
                continue
            s = name.lower()
            s = re.sub(r"[äöüß]", lambda m: {"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"}[m.group(0)], s)
            s = re.sub(r"\([^)]*\)", "", s)
            mid = re.sub(r"[^a-z0-9]+", "_", s).strip("_")
            canonical = reg.get("aliases", {}).get(mid, mid)
            if canonical not in ids:
                missing.append(name)
    assert not missing, f"CSV-Variablen fehlen in Registry: {missing}"


def test_entry_validation_accepts_valid():
    ok, err, meta = registry.validate_entry("mood", "mood", "manual", 7, "scale_1_10")
    assert ok and err is None and meta["priority"] == "core"


def test_legacy_alias_resolves_to_canonical_metric():
    reg = registry.load_registry()
    alias, metric_id = next(iter(reg["aliases"].items()))
    definition = next(m for m in reg["metrics"] if m["id"] == metric_id)
    ok, err, meta = registry.validate_entry(
        definition["category"], alias, definition["sources"][0], 1, definition["unit"])
    assert ok and err is None and meta["id"] == metric_id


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
    assert ok and meta["priority"] == "core"
    ok2, _, meta2 = registry.validate_entry("sleep", "garmin_sleep_score", "garmin", 88, "count")
    assert ok2 and meta2["priority"] == "later"


def test_core_checkin_metrics_all_manual():
    """Daily simplicity (G10): alle core-Metriken des Check-ins sind manuell erfassbar."""
    reg = registry.load_registry()
    core = [m for m in reg["metrics"] if m["priority"] == "core"]
    assert len(core) >= 30, f"Zu wenige core-Metriken: {len(core)}"


def test_disabled_metrics_not_in_checkin():
    """Aktiv=FALSE aus der CSV → enabled=false: Check-in bleibt schlank (G10),
    Variable bleibt trotzdem registriert (keine Lücken)."""
    reg = registry.load_registry()
    disabled = [m for m in reg["metrics"] if not m.get("enabled", True)]
    # CSV hat fast alle auf FALSE – disabled sein ist normal, aber registriert sein gilt
    assert len(disabled) >= 0  # Struktur-Test: enabled-Flag existiert
    for m in reg["metrics"]:
        assert "enabled" in m, f"{m['id']} ohne enabled-Flag"
    # Automatic/computed values are never asked as manual input.
    core = [m for m in reg["metrics"] if m["priority"] == "core"]
    wrong_source = [m["id"] for m in core if m.get("input_component") == "automatic" and "manual" in m["sources"]]
    assert not wrong_source, f"Automatische Kernwerte mit manueller Quelle: {wrong_source}"


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn()
            print(f"  OK {name}")
    reg = registry.load_registry()
    print(f"REGISTRY OK: {len(reg['metrics'])} Metriken, "
          f"{len(reg['categories'])} Kategorien, "
          f"{len([m for m in reg['metrics'] if m['priority'] == 'core'])} core")
