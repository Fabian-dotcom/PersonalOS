"""Analytics-Endpunkte: Daten füllen, dann Zeitreihen/Heatmap/Vergleich/Korrelation/Qualität prüfen."""
import json
import sqlite3
import urllib.request
from pathlib import Path

BASE = "http://localhost:8031"
DB_FILE = Path(__file__).resolve().parent.parent / "server" / "data" / "phase25.db"


def req(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE + path, data=data, method=method,
                               headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=5) as res:
        return json.loads(res.read())


# Saubere DB für deterministische Zählungen
c = sqlite3.connect(DB_FILE)
for t in ("entries", "corrections", "import_history", "sync_log"):
    c.execute(f"DELETE FROM {t}")
c.commit(); c.close()


# Daten füllen: 7 Tage Stimmung (steigend) + Schritte (fallend), + Garmin-Tag + ein manueller Tag ohne Werte
for i, (mood, steps) in enumerate([(2, 10000), (3, 9000), (3, 8500), (4, 8000),
                                   (4, 7000), (5, 6500), (5, 6000)], start=1):
    req("POST", "/entries", {"category": "mood", "metric": "mood", "value": mood,
                             "unit": "scale_1_10", "date": f"2027-01-{i:02d}"})
    req("POST", "/entries", {"category": "health", "metric": "steps", "value": steps,
                             "unit": "count", "date": f"2027-01-{i:02d}", "source": "garmin"})
# Tag ohne Werte (Lücke): 2027-01-08 bleibt leer – kein null-Fill

# 1) Zeitreihe: 7 Tage, Lücke fehlt (hier: alle 7 gefüllt, 08.01. fehlt)
ts = req("GET", "/analytics/timeseries/mood?from=2027-01-01&to=2027-01-08")
assert len(ts) == 7 and all("value" in t for t in ts), ts
assert not any(t["date"] == "2027-01-08" for t in ts), "Lücken-Tag darf nicht erscheinen"

# 2) Quellentrennung
ts_g = req("GET", "/analytics/timeseries/steps?from=2027-01-01&to=2027-01-08&source=garmin")
assert len(ts_g) == 7 and ts_g[0]["source"] == "garmin"
ts_m = req("GET", "/analytics/timeseries/steps?from=2027-01-01&to=2027-01-08&source=manual")
assert len(ts_m) == 0, "manuelle steps wurden nicht erfasst – Lücke korrekt"

# 3) Summary mit Min/Max/Trend
s = req("GET", "/analytics/summary/mood?from=2027-01-01&to=2027-01-07")
assert s["days"] == 7 and s["min"] == 2 and s["max"] == 5, s
assert s["trend"] is not None and s["trend"] > 0, f"Trend steigend erwartet: {s}"

# 4) Heatmap: Verfügbarkeit (metriken pro Tag) + metrik-spezifisch
hm = req("GET", "/analytics/heatmap/2027")
days = {d["date"]: d for d in hm["days"]}
assert days["2027-01-01"]["metrics"] == 2 and days["2027-01-01"]["sources"] == 2
assert "2027-01-08" not in days, "Lücken-Tag fehlt korrekt"
hm_mood = req("GET", "/analytics/heatmap/2027?metric=mood")
assert len(hm_mood["days"]) == 7

# 5) Vergleich Monat-gegen-Monat (hier: 1 Monat) + Quartal
cmp_m = req("GET", "/analytics/compare?metric=mood&granularity=month&year=2027")
assert cmp_m["periods"][0]["period"] == "2027-01" and cmp_m["periods"][0]["days"] == 7
cmp_q = req("GET", "/analytics/compare?metric=mood&granularity=quarter&year=2027")
assert cmp_q["periods"][0]["period"] == "Q1"

# 6) Korrelation: steps sinken, mood steigt → negativer Zusammenhang (Beobachtung)
corr = req("GET", "/analytics/correlation?metric_a=mood&metric_b=steps&from=2027-01-01&to=2027-01-07")
assert corr["n"] == 7 and corr["correlation"] is not None and corr["correlation"] < 0, corr
assert "KEINE Kausalität" in corr["note"]

# 7) Datenqualität: 7 Tage erfasst, Quellenverteilung, Imports
q = req("GET", "/analytics/quality?year=2027")
assert q["days_recorded"] == 7, q
srcs = {s["source"]: s["entries"] for s in q["by_source"]}
assert srcs.get("garmin") == 7 and srcs.get("manual") == 7, q

print("ANALYTICS OK: timeseries, gap-Handling, source-filter, summary, heatmap, compare, correlation, quality")
