"""Voice-Parsing – Weiterentwicklung des AthletOS aiBridge-Ansatzes.
Regelbasiert, erfindet nichts: unklare Werte → confidence 'unconfirmed'.
"""
from __future__ import annotations

import re
from datetime import date

WORD_NUM = {"ein": 1, "eine": 1, "eins": 1, "zwei": 2, "drei": 3, "vier": 4, "fünf": 5,
            "sechs": 6, "sieben": 7, "acht": 8, "neun": 9, "zehn": 10, "elf": 11, "zwölf": 12}


def _num(tok: str):
    tok = tok.replace(",", ".")
    if re.fullmatch(r"\d+(\.\d+)?", tok):
        return float(tok)
    return WORD_NUM.get(tok.lower())


def parse(text: str) -> list[dict]:
    t = text.lower()
    today = date.today().isoformat()
    out: list[dict] = []

    def add(cat, metric, value, unit, conf="unconfirmed"):
        out.append({"category": cat, "metric": metric, "value": value, "unit": unit,
                    "confidence": conf, "date": today, "source": "voice"})

    m = re.search(r"(?:aufgestanden|aufgewacht)\s*(?:um\s*)?(?:halb\s*)?(\d{1,2})(?:\:(\d{2}))?", t)
    if m:
        h, mi = int(m.group(1)), int(m.group(2) or 0)
        if "halb" in t[max(0, m.start() - 8):m.start()]:
            h, mi = (h - 1) % 24, 30
        add("sleep", "wake_time", f"{h:02d}:{mi:02d}", "time")

    m = re.search(r"(?:schlafenszeit|ins bett|gegangen)\D*?(\d{1,2})[:\.\s]+(\d{2})", t)
    if m:
        add("sleep", "bedtime", f"{int(m.group(1)):02d}:{m.group(2)}", "time")

    m = re.search(r"(\d+(?:[.,]\d+)?|\w+)\s*stunden?\s*(?:in\s*der\s*)?schule", t)
    if m and (n := _num(m.group(1))):
        add("school", "school_minutes", n * 60, "min")

    m = re.search(r"(\d+(?:[.,]\d+)?|\w+)\s*stunden?\s*(?:an\s*|für\s*|mit\s*)?(athletos|athleticos|lifeos|financeos|projekt\s+\w+)", t)
    if m and (n := _num(m.group(1))):
        add("productivity", "project_minutes", n * 60, "min")

    m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:km)\s*(?:gelaufen|gelaufene|lauf|joggen)", t)
    if m:
        add("fitness", "run_km", float(m.group(1).replace(",", ".")), "km")

    m = re.search(r"(fitnessstudio|krafttraining|gym|laufen|joggen|rudern|sprint)", t)
    if m:
        add("fitness", "workout_done", True, "bool")
        add("fitness", "workout_type", m.group(1), "text", conf="confirmed")

    m = re.search(r"(\d+)\s*(?:euro|€)", t)
    if m:
        cat = "ausgabe" if any(w in t for w in ("ausgegeben", "gekauft", "bezahlt", "kosten")) else "einnahme"
        add("finance", "expense" if cat == "ausgabe" else "income",
            float(m.group(1)), "eur")

    if "produktiv" in t:
        add("productivity", "productivity_subj", 5 if "sehr" in t else 4, "scale_1_5")
    for w, v in [("stressig", 4), ("entspannt", 2)]:
        if w in t:
            add("mood", "stress", v, "scale_1_5")

    return out
