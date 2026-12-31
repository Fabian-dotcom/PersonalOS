"""AthleticOS-Domainlogik – 1:1 aus reference/AthletOS/src/lib/recovery.ts übernommen."""
from datetime import date, timedelta


def compute_recovery(entry: dict | None, recent_trainings: list[dict]) -> dict:
    """Portiert aus AthletOS `computeRecovery` – identische Gewichte."""
    score = 100.0
    if entry:
        fatigue = max(1, min(5, entry.get("fatigue") or 2))
        soreness = max(1, min(5, entry.get("soreness") or 1))
        quality = max(1, min(5, entry.get("sleep_quality") or 3))
        wellbeing = max(1, min(5, entry.get("wellbeing") or 3))
        score -= (fatigue - 1) * 9
        score -= (soreness - 1) * 6
        score -= (5 - quality) * 5
        score -= (5 - wellbeing) * 4

    today = date.today().isoformat()
    cutoff = (date.today() - timedelta(days=3)).isoformat()
    hard_last3 = sum(1 for t in recent_trainings
                     if (t.get("rpe") or 0) >= 7 and t.get("date", "") >= cutoff)
    if hard_last3 >= 2:
        score -= 15
    if hard_last3 >= 3:
        score -= 15
    if entry and entry.get("sleep_hours") is not None and entry["sleep_hours"] < 6.5:
        score -= 10

    score = max(0, min(100, round(score)))
    level = "gut" if score >= 70 else "ok" if score >= 45 else "kritisch"
    advice, hard_today = {
        "gut": ("Guter Erholungszustand – hartes Training ist heute okay.", True),
        "ok": ("Mittlere Belastung heute. Moderate Einheit statt Intensität.", False),
        "kritisch": ("Erholung berücksichtigen: heute lieber ausruhen.", False),
    }[level]
    return {"score": score, "level": level, "advice": advice, "hard_today": hard_today}
