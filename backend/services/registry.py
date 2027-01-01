"""Data Registry – zentrale Metrik-Definition, Single Source of Truth.

- Lädt registry/registry.json einmalig (versioniert im Repo)
- validiert_entries() prüft jeden Write gegen die Registry (Registry-Pflicht)
- validate_registry() prüft die Registry selbst (Integrität, keine Duplikate)
- custom metrics: benutzerdefinierte Metriken ergänzen die Registry zur Laufzeit
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

REGISTRY_PATH = Path(__file__).resolve().parent.parent.parent / "registry" / "registry.json"


@lru_cache(maxsize=1)
def load_registry() -> dict:
    with open(REGISTRY_PATH, encoding="utf-8") as f:
        return json.load(f)


def reload_registry() -> dict:
    """Nach Custom-Metric-Registrierung: Cache verwerfen."""
    load_registry.cache_clear()
    return load_registry()


def validate_registry() -> list[str]:
    """Registry-Integrität: eindeutige IDs, gültige Enums, Kategorien vorhanden."""
    reg = load_registry()
    errors: list[str] = []
    ids = set()
    for m in reg["metrics"]:
        if m["id"] in ids:
            errors.append(f"Duplikat: {m['id']}")
        ids.add(m["id"])
        if m["category"] not in reg["categories"]:
            errors.append(f"{m['id']}: unbekannte Kategorie {m['category']}")
        if m["unit"] not in reg["units"]:
            errors.append(f"{m['id']}: unbekannte Einheit {m['unit']}")
        if m["frequency"] not in reg["frequencies"]:
            errors.append(f"{m['id']}: unbekannte Frequenz {m['frequency']}")
        if m["priority"] not in reg["priorities"]:
            errors.append(f"{m['id']}: unbekannte Priorität {m['priority']}")
        for s in m["sources"]:
            if s not in reg["known_sources"]:
                errors.append(f"{m['id']}: unbekannte Quelle {s}")
    return errors


def _ensure_registry_extras() -> None:
    """Ergänzt Units/Frequenzen, die beim messdaten.csv-Import dazukamen."""
    reg = load_registry()
    changed = False
    for u in ("cm", "s", "m", "spm", "watt", "kcal", "g", "l", "celsius",
              "portion", "vo2max", "mmhg", "min_per_km", "min_sec", "date",
              "bool_or_text", "scale_1_10", "scale_0_3", "scale_0_5"):
        if u not in reg["units"]:
            reg["units"].append(u); changed = True
    for f in ("weekly", "monthly", "quarterly"):
        if f not in reg["frequencies"]:
            reg["frequencies"].append(f); changed = True
    if changed:
        reg_path = Path(__file__).resolve().parent.parent.parent / "registry" / "registry.json"
        reg_path.write_text(json.dumps(reg, ensure_ascii=False, indent=2), encoding="utf-8")
        reload_registry()


_ensure_registry_extras()


def validate_entry(category: str, metric: str, source: str = "manual",
                   value=None, unit: str | None = None) -> tuple[bool, str | None, dict | None]:
    """Registry-Pflicht (G: keine Tracking-Lücken): unbekannte Metriken
    werden abgelehnt – Benutzer-Metriken müssen registriert werden."""
    reg = load_registry()
    metric = reg.get("aliases", {}).get(metric, metric)
    for m in reg["metrics"]:
        if m["id"] == metric:
            if m["category"] != category:
                return False, f"Metrik {metric} gehört zu Kategorie {m['category']}, nicht {category}", None
            if source not in m["sources"]:
                # Quelle nicht (yet) erlaubt – ab März z. B. garmin für steps
                return False, f"Quelle {source} für {metric} nicht erlaubt (erlaubt: {m['sources']})", None
            if unit and unit != m["unit"]:
                return False, f"Einheit {unit} für {metric} falsch (erwartet: {m['unit']})", None
            return True, None, m
    return False, f"Metrik {metric} ist nicht in der Data Registry registriert", None


def canonical_metric_id(metric: str) -> str:
    """Resolve a historical CSV slug to its stable registry identifier."""
    return load_registry().get("aliases", {}).get(metric, metric)


def register_custom_metric(definition: dict) -> tuple[bool, str | None]:
    """Benutzerdefinierte Tracking-Metrik zur Laufzeit registrieren
    (wird in custom_metrics gespeichert und merged in die Registry)."""
    from database.models.models import CustomMetric, SessionLocal
    required = ("id", "category", "name", "type", "unit", "frequency", "priority", "sources")
    missing = [k for k in required if k not in definition]
    if missing:
        return False, f"Fehlende Felder: {missing}"
    with SessionLocal() as s:
        if s.get(CustomMetric, definition["id"]):
            return False, "Metrik existiert bereits"
        s.add(CustomMetric(id=definition["id"], definition_json=json.dumps(definition)))
        s.commit()
    reload_registry()
    return True, None


def merged_metrics() -> list[dict]:
    """Registry + benutzerdefinierte Metriken (für Validierung & UI)."""
    reg = load_registry()
    metrics = list(reg["metrics"])
    try:
        from database.models.models import CustomMetric, SessionLocal
        with SessionLocal() as s:
            for cm in s.query(CustomMetric).all():
                metrics.append(json.loads(cm.definition_json))
    except Exception:
        pass  # DB noch nicht initialisiert – Basis-Registry reicht
    return metrics
