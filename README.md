# PersonalOS

Ein zentrales Ökosystem für dein gesamtes Leben: **Mobile-first** (Expo/React Native),
modularer Monolith, gemeinsame Datenbasis. Kein Verbund isolierter Apps.

| Modul | Aufgabe |
|---|---|
| **LifeOS** | Gesamtlebensstatistik, Daily Check-in |
| **AthleticOS** | Training, Trainingspläne, sportliche Entwicklung |
| **HealthOS** | Schlaf, Erholung, Garmin/Wearables |
| **CalendarOS** | Termine, Stundenplan, intelligente Umplanung |
| **JournalOS** | Reflexion, Spracheingabe, Tagesberichte |
| **FinanceOS** | Einnahmen, Ausgaben |
| **LearnOS** | Schule, Lernzeit, Weiterbildung |
| **ProjectOS** | Projekte, Aufgaben, Ziele |
| **FocusOS** | Zeitblöcke, Produktivität |

## Anwendung starten (aktuell nutzbar)

### 1. Backend (Pflicht – die Datenbasis)

```powershell
pip install fastapi "uvicorn[standard]" sqlalchemy pydantic
Set-Location backend
python -m uvicorn main:app --port 8000
```

Läuft auf `http://localhost:8000`. Die SQLite-DB wird beim Start automatisch
angelegt (`backend/server/data/lifeos.db`), die Data Registry (81 Metriken,
15 Kategorien) wird mitgeladen und validiert.

Schnelltest: `http://localhost:8000/docs` (interaktive API-Doku, Swagger).

### 2. Mobile-App (Hauptprodukt – Check-in, Spracheingabe, Sync)

```powershell
git clone https://github.com/Fabian-dotcom/AthletOS reference/AthletOS
Copy-Item .env.example .env.local        # EXPO_PUBLIC_API_URL auf deine LAN-IP setzen
Set-Location reference/AthletOS
npm install
npm start                                # → QR-Code, mit „Expo Go" auf dem Handy öffnen
```

Handy und PC müssen im selben Netz sein. Die App funktioniert **vollständig
offline** – Check-ins werden lokal gespeichert und automatisch synchronisiert,
sobald der Server wieder erreichbar ist.

**Tägliche Nutzung:** LifeOS-Tab → Check-in (2–5 Min) → „🎙 Tag erzählen" für
Spracheingabe → Werte bestätigen → speichern. Garmin-Import aktuell über die
API (`POST /imports/garmin` mit Garmin-Daily-JSON – siehe `docs`-UI oben).

### 3. Web-Dashboard (Auswertung – Phase läuft)

```powershell
Set-Location apps/web
npm install
npm run dev      # → http://localhost:5174
```

Zeigt Jahreskalender-Heatmap, Zeitreihen, Vergleiche und Datenqualität –
registry-gesteuert, alle Metriken erscheinen automatisch.

### Direkt über die API nutzen (ohne App)

```powershell
# Metriken ansehen
Invoke-RestMethod http://localhost:8000/registry | ConvertTo-Json -Depth 4

# Check-in speichern
Invoke-RestMethod -Uri http://localhost:8000/checkins -Method Post -Body '{
  "date": "2027-01-01",
  "payload": { "mood": [ { "category": "mood", "metric": "mood", "value": 4, "unit": "scale_1_5" } ] }
}' -ContentType 'application/json'

# Garmin-Tagesdaten importieren (idempotent)
Invoke-RestMethod -Uri http://localhost:8000/imports/garmin -Method Post -Body '{
  "daily": [ { "date": "2027-01-01", "steps": 9500, "restingHeartRate": 52,
               "sleep_hours": 7.2, "sleep_score": 87 } ]
}' -ContentType 'application/json'
```

## Architektur

```
apps/mobile        Expo RN-App (HAUPTPRODUKT – Kalender-, Health-, Notification-Rechte)
apps/web           Dashboard (Registry-gesteuert, Heatmaps, Zeitreihen)
modules/core       EINZIGE Datenschnittstelle für Screens (api.ts + bridge.ts + registry.ts)
backend/           FastAPI: services/ (Business-Logik), integrations/ (Garmin, …)
database/models/   SQLAlchemy ORM (SQLite dev / PostgreSQL prod)
registry/          Data Registry – 81 Metriken, 15 Kategorien (Single Source of Truth)
documentation/     architecture/ (ARCHITECTURE.md v3) · tracking/ · api/
reference/AthletOS Bestandsprojekt – Quelle der übernommenen Logik/UI
```

Verbindliche Architektur: [`documentation/architecture/ARCHITECTURE.md`](documentation/architecture/ARCHITECTURE.md) (v3).
Bestandsaufnahme des alten AthleticOS: [`documentation/architecture/athleticos-audit.md`](documentation/architecture/athleticos-audit.md).

## Sync (Offline-first)

- Schreiben geht **immer** lokal (AsyncStorage-Queue, überlebt App-Neustart)
- Push als Batch-**Transaktion**; Queue-Einträge werden erst nach Server-ACK entfernt
- **Revisionen** je Eintrag: Konflikte (parallele Änderungen zweier Geräte)
  werden erkannt und in einem persistenten Konflikt-Log protokolliert –
  nichts wird still überschrieben
- Retry mit Backoff (500 ms → 30 s) bei Verbindungsverlust / Server-Fehlern
- **Korrekturen statt Überschreiben:** aktualisierte Garmin-Werte landen in
  `corrections` (alter Wert bleibt nachvollziehbar) + Import-Historie

Getestete Ausfallszenarien: Server offline während Push, App-Neustart nach
Tagen, WLAN→Mobilfunk, 500er-Fehler, Mehrfach-Push (Idempotenz), 120 Einträge
im Batch, Zwei-Geräte-Konflikt, Garmin-Retry ohne Duplikate.

## Tests

```powershell
Set-Location backend
python tests/test_registry.py      # Data Registry: Integrität, 15 Kategorien
python tests/test_regression.py    # Recovery/Garmin-Logik vs. AthletOS-Original
python tests/test_garmin_e2e.py    # Garmin End-to-End (Server auf :8031 nötig)
python tests/test_phase25.py       # Sync-Härtung (Server auf :8031 nötig)
python tests/test_sync.py          # Basis-Sync

Set-Location apps/mobile           # (Junction auf reference/AthletOS)
npx tsc -p tsconfig.json --noEmit  # Typecheck
```

CI läuft bei jedem Push (GitHub Actions): Registry-Test, Regressionstests,
Syntax-Check, Mobile-Typecheck.

## Releases

Siehe [Releases](../../releases). Changelog pro Version in der Release-Notiz.
