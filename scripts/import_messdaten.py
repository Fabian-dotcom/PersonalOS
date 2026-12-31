"""Importiert messdaten.csv in die Data Registry (registry/registry.json).

Regeln:
- Dedupe gegen bestehende Metriken (semantisch: gleiche id → merge, sonst neu)
- CSV-Bereiche, die nicht in den 15 LifeOS-Kategorien liegen, werden als
  NEUE Kategorien registriert (Körper, Gym, Laufen, Rudern, Sport, Kopf,
  Erfolg, Geld, Alltag, Rückblick sind echte Lebensbereiche – keine 15er-Kappe)
- Prio A/B/C → priority core/extended/extended (C = later für Auto-Quellen)
- "Erfassung: Uhr/Auto" → sources um garmin/phone/pc_timer erweitern
- Skalen 1–10 (CSV) statt 1–5: eigene Einheit scale_1_10
- CSV-Spalte Aktiv wird als enabled=false übernommen (du entscheidest pro
  Variable, was an ist – Registry-Eintrag existiert trotzdem, keine Lücken)

Danach: registry version bump + validate_registry()
"""
import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSV = ROOT / "messdaten.csv"
REG = ROOT / "registry" / "registry.json"

FREQ_MAP = {
    "Täglich": "daily",
    "Pro Ereignis": "event",
    "Wöchentlich": "weekly",
    "Monatlich": "monthly",
    "Quartal": "quarterly",
}
UNIT_MAP = {
    "1–10": "scale_1_10", "1-10": "scale_1_10",
    "1 Tipp": "bool_or_text",   # 1-Tipp-Eingaben: bool (Ja/Nein) oder kurzer Text
}
AUTO_SOURCES = {"Auto": ["garmin", "phone", "pc_timer"]}
UHR_SOURCES = {"Uhr": ["garmin", "phone"]}

"""Bereich-Mapping: deutsche CSV-Bereiche auf bestehende Registry-Kategorien.
Nur Bereiche ohne Entsprechung bleiben eigene (neue) Kategorien –
verhindert semantische Dubletten (Kopf vs. mood, Geld vs. finance, …)."""
CATEGORY_MAP = {
    "Schlaf": "sleep", "Körper": "health", "Gesundheit": "health",
    "Fitness": "fitness", "Gym": "fitness", "Laufen": "fitness",
    "Rudern": "fitness", "Sport": "fitness",
    "Ernährung": "nutrition", "Kopf": "mood", "Lernen": "school",
    "Produktivität": "productivity", "Projekte": "goals", "Erfolg": "goals",
    "Geld": "finance", "Soziales": "social", "Digital": "digital",
    "Alltag": "productivity", "Orte": "location", "Freizeit": "leisure",
    "Umfeld": "location", "Rückblick": "growth",
}


def slugify(de: str) -> str:
    """Stabile Metrik-ID aus deutschem Namen (deterministisch, keine Übersetzung)."""
    s = de.lower()
    s = re.sub(r"[äöüß]", lambda m: {"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"}[m.group(0)], s)
    s = re.sub(r"\([^)]*\)", "", s)          # Klammern raus
    s = re.sub(r"[^a-z0-9]+", "_", s).strip("_")
    return s


def unit_for(csv_unit: str) -> str:
    u = csv_unit.strip()
    if u in UNIT_MAP:
        return UNIT_MAP[u]
    # "€, Quelle", "km, min", "min:s", "Name, Dosis" → Text-Metrik mit Struktur
    if "," in u:
        return "text"
    aliases = {
        "Uhrzeit": "time", "Uhr": "time", "h": "h", "min": "min",
        "Anzahl": "count", "Stunden": "h", "kg": "kg", "cm": "cm", "°C": "celsius",
        "%": "percent", "% erreicht": "percent", "bpm": "bpm", "ms": "ms",
        "€": "eur", "ml/kg/min": "vo2max", "mmHg": "mmhg", "s": "s",
        "m": "m", "spm": "spm", "Watt": "watt", "kcal": "kcal", "g": "g",
        "l": "l", "Portionen": "portion", "mg / Getränke": "text",
        "Getränke": "count", "Seiten": "count", "0–3": "scale_0_3", "0-3": "scale_0_3",
        "0–5": "scale_0_5", "0-5": "scale_0_5", "Von–bis": "text",
        "min/km": "min_per_km", "min:s": "min_sec", "min je Zone": "text",
        "km / Sätze": "text", "kg / Sätze": "text", "min, Spiel": "text",
        "km, min": "text", "m, min": "text", "km, Hm": "text", "Art, min": "text",
        "Note, Fach": "text", "Name, Dosis": "text", "Datum, Notiz": "text",
        "Titel, 1–10": "text", "Foto": "text", "Video": "text",
        "Zuhause/woanders": "text", "Schule/frei/Ferien": "text",
        "1–10 je Bereich": "text", "°C, Art": "text", "h je Tag": "h",
        "Text": "text", "Auswahl": "text", "Datum": "date", "Titel": "text",
        "Wort": "text", "Aufgabe": "text", "Ort": "text", "Gericht": "text",
        "Name": "text", "Art": "text", "Text, Grund": "text", "Text, geklärt?": "text",
        "€, Person": "text", "€, Grund": "text", "€, Text": "text",
        "Projekt, min": "text", "Übung, Wert": "text", "Note": "note",
        "1 Satz": "text", "Titel, Zeit": "text", "Datum, Text": "text",
        "Wochenrückblick": "text", "min / Zweck": "text", "h": "h",
    }
    if u in aliases:
        return aliases[u]
    return "text"       # unbekannt → Text (nie Daten verlieren, G6)


def main() -> None:
    reg = json.loads(REG.read_text(encoding="utf-8"))
    existing = {m["id"] for m in reg["metrics"]}
    existing_categories = dict(reg["categories"])

    added, skipped = [], []
    with open(CSV, encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            name = (row.get("Was tracken") or "").strip()
            if not name:
                continue
            bereich = (row.get("Bereich") or "").strip()
            prio = (row.get("Prio") or "C").strip().upper()
            haeufig = (row.get("Wie oft") or "").strip()
            csv_unit = (row.get("Einheit / Format") or "").strip()
            erfassung = (row.get("Erfassung") or "").strip()
            aktiv = (row.get("Aktiv") or "FALSE").strip().upper() == "TRUE"

            mid = slugify(name)
            if mid in existing:
                skipped.append(mid)
                continue
            existing.add(mid)

            category = CATEGORY_MAP.get(bereich, bereich)
            if category and category not in existing_categories:
                existing_categories[category] = bereich or category

            # Quellen: Erfassung → Auto = Wearables/Phone/PC, Uhr = Wearables
            sources = ["manual"]
            if erfassung == "Auto":
                sources += AUTO_SOURCES["Auto"]
            elif erfassung == "Uhr":
                sources += UHR_SOURCES["Uhr"]
            # Prio A = core (Check-in), B/C = extended; C nur als Struktur vorhanden
            priority = "core" if prio == "A" else ("extended" if prio == "B" else "later")

            reg["metrics"].append({
                "id": mid,
                "category": category,
                "name": name,
                "type": "boolean" if csv_unit in ("Ja/Nein",) else "number" if unit_for(csv_unit) in (
                    "min", "h", "km", "ml", "eur", "bpm", "count", "ms", "kg", "cm",
                    "celsius", "percent", "s", "m", "spm", "watt", "kcal", "g", "l",
                    "portion", "vo2max", "mmhg") else "integer" if unit_for(csv_unit).startswith("scale") else "string",
                "unit": unit_for(csv_unit),
                "frequency": FREQ_MAP.get(haeufig, "event"),
                "priority": priority,
                "sources": sources,
                "enabled": aktiv,           # du aktivierst pro Variable (Check-in-Filter)
                "csv_prio": prio,           # Herkunft dokumentiert
                "csv_capture": erfassung,
            })
            added.append(mid)

    # Neue Einheiten ergänzen
    for u in ("scale_1_10", "scale_0_3", "scale_0_5", "celsius", "portion", "vo2max",
              "mmhg", "watt", "kcal", "g", "l", "min_per_km", "min_sec", "date",
              "bool_or_text"):
        if u not in reg["units"]:
            reg["units"].append(u)

    reg["categories"] = existing_categories
    version = reg["version"].split(".")
    reg["version"] = f"{version[0]}.{int(version[1]) + 1}.0"
    reg["updated"] = "2026-12-31"
    reg["imported_from"] = "messdaten.csv (Fabians Tracking-Liste)"

    REG.write_text(json.dumps(reg, ensure_ascii=False, indent=2), encoding="utf-8")
    cats = {}
    for m in reg["metrics"]:
        cats[m["category"]] = cats.get(m["category"], 0) + 1
    print(f"Registriert: {len(reg['metrics'])} Metriken in {len(reg['categories'])} Kategorien")
    print(f"Neu aus CSV: {len(added)}, übersprungen (bereits vorhanden): {len(skipped)}")
    for c, n in sorted(cats.items()):
        print(f"  {c}: {n}")


if __name__ == "__main__":
    main()
