# PersonalOS – Architektur v2 (modularer Monolith)

Stand: 30.12.2026. Ersetzt die frühere Multi-App-Architektur.

## Kernentscheidung

**Eine App, eine Datenbank, ein Backend** – aber sauber getrennte Module im Code.
**Mobile-first:** das primäre Produkt ist die **Expo/React-Native-App** (mit
Systemrechten: Kalender, Notifications, Health). Web/Dashboard ist sekundär.

```
personal-os/
├── apps/
│   ├── mobile/            Expo RN – HAUPTPRODUKT (allen Systemrechte)
│   ├── web/               Dashboard/Analytics (PWA, sekundär)
│   └── desktop/           später (Tauri/Electron), gleiche Web-Codebase
├── modules/               Domain-Logik, von allen Apps geteilt
│   ├── core/              types, api-client, sync, store-bridge
│   ├── life/              Check-in, Kennzahlen
│   ├── athletic/          Trainings, Pläne, Recovery (aus AthletOS übernommen)
│   ├── health/            Schlaf, Garmin, Wearables
│   ├── finance/
│   ├── calendar/          Events, Stundenplan, Scheduler (aus AthletOS übernommen)
│   ├── journal/           Reflexion, Sprachinput
│   └── productivity/
├── backend/
│   ├── api/               FastAPI Router (pro Modul)
│   ├── services/          Business-Logik
│   ├── integrations/      Garmin, Health Connect, PC-Timer, Calendar
│   ├── analytics/         Kennzahlen, Heatmap-Aggregation
│   └── main.py            App-Entry
├── database/
│   ├── models/            SQLAlchemy ORM
│   └── migrations/        Alembic
├── documentation/
│   ├── architecture/      Bestandsaufnahme + Architekturentscheidungen
│   ├── tracking/          Tracking-Schema
│   └── api/
└── reference/AthletOS/    Altes Repo (nur Lesen, als Referenz)
```

## Branch-Strategie (unterschiedliche Zielplattformen)

| Branch        | Inhalt                                          |
| ------------- | ----------------------------------------------- |
| `main`        | Gemeinsamer Kern: modules/, backend/, database/ |
| `app/mobile`  | Expo RN App (primär – volle Systemrechte)       |
| `app/web`     | Web-Dashboard/PWA                               |
| `app/desktop` | später                                          |

Alle Branches nutzen dieselben `modules/` und dieselbe REST-API.

## Datenfluss

```
Expo App (Offline-First, AsyncStorage-Cache)
    │  REST (Sync bei Verbindung)
    ▼
FastAPI  ──►  SQLAlchemy  ──►  SQLite (dev) / PostgreSQL (prod)
    ▲
    └── integrations: Garmin / Health Connect / PC-Timer / Calendar
```

- Jeder Eintrag = ein `entries`-Row (Schema wie v1, siehe documentation/tracking)
- Mobile schreibt zuerst lokal, sync pusht Batch (`/sync/push`, `/sync/pull?since=…`)
- Systemrechte (Kalender lesen/schreiben, Health, Notifications) existieren
  **nur im Mobile-Branch** – deshalb mobile-first.
