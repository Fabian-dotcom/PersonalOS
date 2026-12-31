"""Analytics – Auswertungsendpunkte für das Web-Dashboard.

Anforderungen (Dashboard-Meilenstein):
- Registry-gesteuert: Metriken kommen aus der Data Registry
- Keine erfundenen Daten: fehlende Tage fehlen im Ergebnis (kein null-Fill)
- Quellentrennung: Werte können pro Quelle gefiltert werden
- Zeitraumfilter: Tag/Woche/Monat/Quartal/Jahr + frei (from/to)
- Korrelationen: Pearson-Koeffizient NUR als Beobachtung (keine Kausalität)
- Performance: Aggregation in SQL, nicht in Python
"""
from __future__ import annotations

from datetime import date, datetime, timedelta

from fastapi import APIRouter, Query
from sqlalchemy import func, select, cast as sa_cast, Float as sa_Float

from database.models.models import (Correction, Entry, ImportHistory,
                                    SessionLocal)

router = APIRouter(prefix="/analytics", tags=["analytics"])


def _rows(metric: str, date_from: str, date_to: str, source: str | None):
    """Tagesaggregation eines Metrik-Werts in SQL (performance-tauglich)."""
    q = (select(Entry.date,
                func.avg(sa_cast(Entry.value, sa_Float)).label("avg"),
                func.min(sa_cast(Entry.value, sa_Float)).label("min"),
                func.max(sa_cast(Entry.value, sa_Float)).label("max"),
                func.count(Entry.id).label("n"))
         .where(Entry.metric == metric, Entry.date >= date_from,
                Entry.date <= date_to, Entry.status == "recorded",
                Entry.value.isnot(None))
         .group_by(Entry.date).order_by(Entry.date))
    if source:
        q = q.where(Entry.source == source)
    with SessionLocal() as s:
        return [dict(r._mapping) for r in s.execute(q)]


@router.get("/timeseries/{metric}")
def timeseries(metric: str, date_from: str = Query(..., alias="from"),
               date_to: str = Query(..., alias="to"), source: str | None = None):
    """Zeitreihe eines Metrik-Werts – fehlende Tage fehlen (kein null-Fill, G)."""
    return [{"date": r["date"], "value": r["avg"], "min": r["min"],
             "max": r["max"], "count": r["n"], "source": source or "all"}
            for r in _rows(metric, date_from, date_to, source)]


@router.get("/summary/{metric}")
def summary(metric: str, date_from: str = Query(..., alias="from"),
            date_to: str = Query(..., alias="to"), source: str | None = None):
    """Min/Max/Durchschnitt/Trend über einen Zeitraum."""
    rows = _rows(metric, date_from, date_to, source)
    if not rows:
        return {"metric": metric, "days": 0, "avg": None, "min": None,
                "max": None, "trend": None}
    values = [r["avg"] for r in rows]
    # Trend: Differenz Mittelwert zweite Hälfte vs. erste Hälfte (Beobachtung, keine Kausalität)
    half = len(values) // 2
    trend = None
    if half:
        first, second = values[:half], values[half:]
        trend = round(sum(second) / len(second) - sum(first) / len(first), 3)
    return {"metric": metric, "days": len(rows),
            "avg": round(sum(values) / len(values), 3),
            "min": min(r["min"] for r in rows), "max": max(r["max"] for r in rows),
            "trend": trend}


@router.get("/heatmap/{year}")
def heatmap(year: int, metric: str | None = None, source: str | None = None):
    """Jahreskalender-Daten: pro Tag ein Wert pro Metrik (oder Datenverfügbarkeit).

    - Ohne metric: pro Tag die Anzahl unterschiedlicher erfasster Metriken
      (= Datenverfügbarkeit, für die GitHub-artige Heatmap)
    - Mit metric: Tagesdurchschnitt der Metrik
    Farben/Skala interpretiert das UI metrik-spezifisch (Registry: unit +
    Richtungsinfo) – hier nur Rohwerte.
    """
    date_from, date_to = f"{year}-01-01", f"{year}-12-31"
    with SessionLocal() as s:
        if metric:
            rows = _rows(metric, date_from, date_to, source)
            return {"year": year, "metric": metric,
                    "days": [{"date": r["date"], "value": r["avg"]} for r in rows]}
        # Datenverfügbarkeit pro Tag
        rows = s.execute(
            select(Entry.date, func.count(func.distinct(Entry.metric)).label("metrics"),
                   func.count(func.distinct(Entry.source)).label("sources"))
            .where(Entry.date >= date_from, Entry.date <= date_to,
                   Entry.status == "recorded")
            .group_by(Entry.date).order_by(Entry.date)).all()
        return {"year": year, "metric": None,
                "days": [{"date": r.date, "metrics": r.metrics, "sources": r.sources}
                         for r in rows]}


@router.get("/compare")
def compare(metric: str, granularity: str = Query(..., pattern="^(week|month|quarter|year)$"),
            year: int = 2027, source: str | None = None):
    """Vergleiche: Woche-gegen-Woche, Monat-gegen-Monat usw. (Python-Gruppierung)."""
    date_from, date_to = f"{year}-01-01", f"{year}-12-31"
    rows = _rows(metric, date_from, date_to, source)
    if not rows:
        return {"metric": metric, "granularity": granularity, "periods": []}
    buckets: dict[str, list[float]] = {}
    for r in rows:
        d = date.fromisoformat(r["date"])
        if granularity == "week":
            key = f"KW {d.isocalendar()[1]}"
        elif granularity == "month":
            key = f"{d.year}-{d.month:02d}"
        elif granularity == "quarter":
            key = f"Q{(d.month - 1) // 3 + 1}"
        else:
            key = str(d.year)
        buckets.setdefault(key, []).append(r["avg"])
    return {"metric": metric, "granularity": granularity,
            "periods": [{"period": k, "avg": round(sum(v) / len(v), 3), "days": len(v)}
                        for k, v in sorted(buckets.items())]}


@router.get("/correlation")
def correlation(metric_a: str, metric_b: str,
                date_from: str = Query(..., alias="from"),
                date_to: str = Query(..., alias="to"),
                source: str | None = None):
    """Pearson-Korrelation zweier Metriken über gemeinsame Tage.

    WICHTIG (Anforderung 5): Das Ergebnis ist eine BEOBACHTUNG, keine Kausal-
    aussage. Beide Metriken müssen am selben Tag erfasst sein (Paare); Tage, an
    denen eine der Metriken fehlt, werden ausgeschlossen (keine erfundenen Daten).
    """
    a_rows = {r["date"]: r["avg"] for r in _rows(metric_a, date_from, date_to, source)}
    b_rows = {r["date"]: r["avg"] for r in _rows(metric_b, date_from, date_to, source)}
    common = sorted(set(a_rows) & set(b_rows))
    if len(common) < 3:
        return {"metric_a": metric_a, "metric_b": metric_b, "n": len(common),
                "correlation": None,
                "note": "Zu wenige gemeinsame Tage für eine Aussage (min. 3)."}
    xs, ys = [a_rows[d] for d in common], [b_rows[d] for d in common]
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    cov = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    var_x = sum((x - mx) ** 2 for x in xs) ** 0.5
    var_y = sum((y - my) ** 2 for y in ys) ** 0.5
    r = round(cov / (var_x * var_y), 3) if var_x and var_y else None
    strength = ("stark" if abs(r) >= 0.7 else "mittel" if abs(r) >= 0.4
                else "schwach") if r is not None else "n/a"
    direction = "positiv" if (r or 0) > 0 else "negativ" if (r or 0) < 0 else "keine"
    return {"metric_a": metric_a, "metric_b": metric_b, "n": len(common),
            "correlation": r, "interpretation": f"{strength}er {direction} Zusammenhang",
            "note": ("Beobachtung, KEINE Kausalität. Gemeinsame Korrelation mit "
                     "dritten Faktoren (Schule, Urlaub, …) ist nicht ausgeschlossen.")}


@router.get("/quality")
def data_quality(year: int = 2027):
    """Datenqualität: fehlende Tage, Importfehler, Korrekturen, Quellenverteilung."""
    date_from, date_to = f"{year}-01-01", f"{year}-12-31"
    # Vollständigkeit nur bis heute messbar (Zukunft ist nicht "fehlend")
    effective_to = min(date_to, date.today().isoformat())
    if effective_to < date_from:
        effective_to = None          # Jahr liegt komplett in der Zukunft
    days_expected = len(_days(date_from, effective_to)) if effective_to else 0

    with SessionLocal() as s:
        days_recorded = s.scalar(
            select(func.count(func.distinct(Entry.date)))
            .where(Entry.date >= date_from, Entry.date <= date_to))
        by_source = s.execute(
            select(Entry.source, func.count(Entry.id).label("n"))
            .where(Entry.date >= date_from, Entry.date <= date_to)
            .group_by(Entry.source)).all()
        n_corrections = s.query(Correction).filter(
            Correction.corrected_at >= datetime.fromisoformat(date_from)).count()
        imports = s.query(ImportHistory).filter(
            ImportHistory.imported_at >= datetime.fromisoformat(date_from)).all()
    days_recorded = days_recorded or 0

    return {
        "year": year,
        "days_expected": days_expected,
        "days_recorded": days_recorded,
        "completeness": (round(days_recorded / days_expected * 100, 1)
                          if days_expected else None),
        "completeness_note": ("Jahr läuft noch – Vollständigkeit bezieht sich auf vergangene Tage"
                               if effective_to and effective_to < date_to else
                               "Jahr in der Zukunft" if not days_expected else
                               "Jahr abgeschlossen"),
        "by_source": [{"source": r[0], "entries": r[1]} for r in by_source],
        "corrections": n_corrections,
        "imports": {"total": len(imports),
                    "failed": sum(1 for i in imports if i.errors),
                    "entries_imported": sum(i.entries_count for i in imports)},
    }


def _days(date_from: str, date_to: str) -> list[str]:
    d, out = date.fromisoformat(date_from), []
    while d <= date.fromisoformat(date_to):
        out.append(d.isoformat()); d += timedelta(days=1)
    return out
