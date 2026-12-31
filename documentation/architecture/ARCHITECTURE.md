# PersonalOS – Verbindliche Architektur v3

**Status: VERBINDLICH.** Diese Datei ist die einzige Architekturdefinition.
Sie ersetzt alle früheren Beschreibungen (SPEC.md v1 Multi-App, personalos-architecture.md v2).
Änderungen nur mit Versionsbump und Commit-Nachricht.

Stand: 30.12.2026 · v3.0

---

## 1. Grundsatzentscheidungen (unveränderlich)

| #   | Entscheidung                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G1  | **Modularer Monolith**: eine App, eine DB, ein Backend. Module sind Code-Grenzen, keine Services.                                                                  |
| G2  | **Mobile-first**: primäres Produkt ist die Expo/RN-App (Systemrechte: Kalender, Health, Notifications). Web ist Dashboard-Ergänzung.                               |
| G3  | **Offline-first, ausnahmslos**: jede Schreiboperation landet zuerst lokal, dann Sync. Keine Funktion darf zuerst einen Server-Request ausführen.                   |
| G4  | **`modules/core` ist die einzige Datenschnittstelle.** Screens importieren niemals `src/lib/store` (AsyncStorage) noch Backend-Endpunkte direkt.                   |
| G5  | **Keine doppelten Daten**: alle Module teilen dieselben Tabellen. Eine Information existiert genau einmal, referenziert über `entries`/Domain-Tabellen.            |
| G6  | **Keine verlorenen Daten**: Queue überlebt App-Neustart; Queue-Einträge werden erst nach Server-ACK entfernt; Konflikte werden protokolliert, nie still verworfen. |
| G7  | **Objektiv vs. subjektiv getrennt**: Garmin-Score ≠ persönliche Einschätzung. Separate Metriken, separate Quellen.                                                 |
| G8  | **Kein künstlicher Gesamtscore** über alle Lebensbereiche.                                                                                                         |
| G9  | **Fehlende Werte sind keine schlechten Werte**: `status` in (`recorded`, `not_recorded`, `not_available`, `not_applicable`).                                       |
| G10 | **Daily simplicity**: alles Automatische läuft ohne Zutun; der manuelle Check-in dauert 2–5 Minuten.                                                               |

---

## 2. Systemaufbau

```
┌────────────────────────────────────────────────┐
│                PERSONAL OS                     │
│   LifeOS · AthleticOS · HealthOS · FinanceOS   │
│   FocusOS · LearnOS · ProjectOS · JournalOS    │
│                 CalendarOS                     │
├────────────────────────────────────────────────┤
│              MODULES/CORE  (G4)                │
│   api.ts (Sync) · bridge.ts (Store)            │
│   data-registry.ts (Schema-Validierung)        │
├────────────────────────────────────────────────┤
│               BACKEND (FastAPI)                │
│   api/ · services/ · integrations/ · analytics │
├────────────────────────────────────────────────┤
│           DATABASE (SQLAlchemy ORM)            │
│   SQLite (dev)  →  PostgreSQL (prod)           │
├────────────────────────────────────────────────┤
│            DATA INTEGRATIONS                   │
│   Garmin · Health Connect · Kalender · PC      │
└────────────────────────────────────────────────┘
```

## 3. Datenfluss (Schreiben)

```
Screen → modules/core (bridge) → lokale Speicherung (sofort, G3)
                               → Sync-Queue (persistiert)
                               → Push-Batch-Transaktion
                               → ACK → Queue-Eintrag entfernt
                               → Konflikt? → conflict_log (G6)
```

## 4. Data Registry (Phase 4, neu)

**Die Data Registry ist die zentrale Definition jeder Tracking-Variable.**
Alle Module lesen und schreiben nur registrierte Metriken; neue Datenquellen
erweitern ausschließlich das `sources`-Array einer Variable – die Variable
selbst bleibt stabil (→ vergleichbare Jahresstatistiken).

- Definition: `registry/registry.json` (versioniert, im Repo)
- Validierung: Backend prüft jeden Write gegen die Registry (`/registry/validate`)
- Auslieferung: `GET /registry` – Module cachen lokal
- Erweiterung um: Datenqualität, Importhistorie, Korrekturen, Zeiträume,
  benutzerdefinierte Metriken (siehe §5)

## 5. Datenmodell (final, Phase 4)

**Kern:** `entries` (universeller Log) + Domain-Tabellen (events, trainings, …).

Neu in v3:

| Tabelle          | Zweck                                                                                                           |
| ---------------- | --------------------------------------------------------------------------------------------------------------- |
| `sources`        | Registrierte Datenquellen (garmin, phone, pc_timer, calendar, manual, voice, athleticos, …) mit Vertrauensstufe |
| `import_history` | Jeder Import: Quelle, Zeitpunkt, Anzahl, Fehler – nachvollziehbare Importhistorie                               |
| `corrections`    | Korrekturen: verweist auf Entry, hält alten/neuen Wert + Grund (niemals überschreiben, immer korrigieren)       |
| `custom_metrics` | Benutzerdefinierte Tracking-Metriken (Registry-Erweiterung zur Laufzeit)                                        |
| `periods`        | Zeiträume (Schuljahre, Urlaub, Krankheitsphasen) für Zeiträum-Analysen                                          |

Vollständige Feld-Definition: `database/models/models.py`.

## 6. Verbindliches Tracking-Schema 2027

Alle 15 Kategorien und sämtliche Variablen sind in `registry/registry.json`
registriert **bevor** das Jahr startet (G: „keine nachträglichen Lücken").
Das Schema leitet sich aus der ursprünglichen Lebensbereiche-Definition ab
(sleep, health, fitness, school, productivity, time, finance, nutrition,
leisure, digital, growth, social, mood, location, goals).

Datentypen: `daily` / `event` / `automatic`.
Prioritäten: `core` (täglicher Check-in), `extended` (Event-Erfassung), `later` (wenn Quelle verfügbar).

## 7. Branch-Strategie

| Branch        | Inhalt                                         |
| ------------- | ---------------------------------------------- |
| `main`        | Kern: modules/, backend/, database/, registry/ |
| `app/mobile`  | Expo RN App                                    |
| `app/web`     | Web-Dashboard                                  |
| `app/desktop` | später                                         |

## 8. QS-Pflichten (jede Phase)

1. `tsc --noEmit` (Mobile-App) – exit 0
2. `backend/tests/test_regression.py` – Recovery/Garmin vs. AthletOS-Original
3. `backend/tests/test_phase25.py` – 11 Sync-Ausfallszenarien
4. `backend/tests/test_registry.py` – Schema-Validierung (neu, Phase 4)
5. Registry-Check: jede geschriebene Metrik muss registriert sein

## 9. Abweichungen von v2 (Changelog)

- v1 (Multi-Apps mit eigenen DBs) → verworfen
- v2 (Bridge teilweise nur Durchreichung) → v3: Bridge ist vollständig
  offline-first (G3), inkl. Updates/Löschungen/Bulk
- Neu: Data Registry als Single Source of Truth für Metriken (§4)
- Neu: Quellen-/Import-/Korrektur-/Zeitraum-Tabellen (§5)
