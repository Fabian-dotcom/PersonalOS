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

## Architektur

```
apps/mobile        Expo RN-App (HAUPTPRODUKT – Kalender-, Health-, Notification-Rechte)
modules/core       EINZIGE Datenschnittstelle für Screens (api.ts + bridge.ts)
backend/           FastAPI: services/ (Business-Logik), integrations/ (Garmin, …)
database/models/   SQLAlchemy ORM (SQLite dev / PostgreSQL prod)
documentation/     architecture/ · tracking/ · api/
reference/AthletOS Bestandsprojekt – Quelle der übernommenen Logik/UI
```

Details: [`documentation/architecture/personalos-architecture.md`](documentation/architecture/personalos-architecture.md),
Bestandsaufnahme des alten AthleticOS: [`documentation/architecture/athleticos-audit.md`](documentation/architecture/athleticos-audit.md).

## Setup

```powershell
# 1. Backend (SQLite wird automatisch initialisiert)
pip install fastapi "uvicorn[standard]" sqlalchemy
Set-Location backend
python -m uvicorn main:app --port 8000

# 2. Mobile-App
git clone https://github.com/Fabian-dotcom/AthletOS reference/AthletOS
Set-Location reference/AthletOS
npm install
Copy-Item ..\..\.env.example ..\..\.env.local   # EXPO_PUBLIC_API_URL anpassen
npm start                                        # Expo Go auf dem Handy
```

API-URL wird über `.env.local` (`EXPO_PUBLIC_API_URL`) konfiguriert – keine
IPs im Code. Handy und PC müssen im selben Netz sein.

## Sync (Offline-first)

- Schreiben geht **immer** lokal (AsyncStorage-Queue, überlebt App-Neustart)
- Push als Batch-**Transaktion**; Queue-Einträge werden erst nach Server-ACK entfernt
- **Revisionen** je Eintrag: Konflikte (parallele Änderungen zweier Geräte)
  werden erkannt und in einem persistenten Konflikt-Log protokolliert –
  nichts wird still überschrieben
- Retry mit Backoff (500 ms → 30 s) bei Verbindungsverlust / Server-Fehlern

Getestete Ausfallszenarien (Phase 2.5): Server offline während Push, App-Neustart
nach Tagen, WLAN→Mobilfunk, 500er-Fehler, Mehrfach-Push (Idempotenz), 120 Einträge
im Batch, Zwei-Geräte-Konflikt.

## Tests

```powershell
Set-Location backend
python tests/test_phase25.py       # Sync-Härtung (Server auf :8031 nötig)
python tests/test_regression.py    # Recovery/Garmin-Logik vs. AthletOS-Original
python tests/test_sync.py          # Basis-Sync

Set-Location apps/mobile           # (Junction auf reference/AthletOS)
npx tsc -p tsconfig.json --noEmit  # Typecheck
```

## Releases

Siehe [Releases](../../releases). Changelog pro Version in der Release-Notiz.
