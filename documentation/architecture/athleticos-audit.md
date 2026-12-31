# AthleticOS – Technische Bestandsaufnahme (Referenz: `reference/AthletOS`)

Analyse vom 30.12.2026. Stand: v1.2.0.

## 1. Stack

| Bereich | Technologie | Bewertung |
|---|---|---|
| Framework | Expo SDK 58, React Native 0.88, React 19 | Sehr aktuell, **Behalten** |
| Navigation | expo-router (Tabs + Stack) | Bewährt, **Behalten** |
| State | Eigener immutabler Store (`useSyncExternalStore` + AsyncStorage) | **Überarbeiten** – wird ersetzt durch Server-API + lokaler Cache (siehe unten) |
| Diagramme | victory-native | **Behalten** (RN-nativ, React-web-recharts ersetzt es hier) |
| Tests | Eigene Node-Testskripte (`qa/`) | Muster **Behalten** |
| Persistenz | AsyncStorage, JSON-Blob, versioniert, `.broken`-Backup | **Überarbeiten** – Migration zu SQLAlchemy-Backend; `.broken`-Muster bleibt für Offline-Cache |

## 2. Datenmodell (src/lib/types.ts) – die eigentliche Stärke

| Entity | Entscheidung | Begründung |
|---|---|---|
| `AppEvent` (flexibel/fest, Repeat, Priorität) | **Übernehmen** | Kern von CalendarOS; `flexible`-Flag ist Grundlage des Schedulers |
| `Task`, `ProjectTask` | **Übernehmen** | ProjectOS-Basis |
| `TrainingSession` + `WorkoutSet` (RPE, Distanz, Sätze) | **Übernehmen** | AthleticOS-Kern; RPE fließt in Recovery |
| `WorkoutPlan` + `WorkoutPlanExercise` | **Übernehmen** | Trainingsplanung |
| `Meal`, `Recipe`, `ShoppingItem` | **Übernehmen** | Nutrition-Modul |
| `SleepRecord` | **Übernehmen** | HealthOS; erweitert um Garmin-Score, Phasen, Ort |
| `RecoveryEntry` | **Übernehmen** | Recovery-Logik (`recovery.ts`) inkl. Score-Formel wird 1:1 portiert |
| `SchoolSubject` (Stundenplan) | **Übernehmen** | LearnOS/CalendarOS |
| `Settings` | **Übernehmen** | Nutzerprofil im Core |
| Einzelne `CategoryKey`-Liste | **Ersetzen** |LifeOS-15-Kategorien-Schema (superset) |

## 3. Logik-Module (src/lib)

| Datei | Entscheidung | Zielort |
|---|---|---|
| `recovery.ts` (Score-Formel) | **Übernehmen (1:1)** | modules/athletic |
| `scheduler.ts` (Umplanung, `freeGaps`, feste Termine nie verschieben) | **Übernehmen** | modules/calendar |
| `garmin.ts` (Schema + Offline-Import + Validierung) | **Übernehmen** | backend/integrations/garmin – das Schema passt exakt zu unserem Entry-Modell |
| `aiBridge.ts` (Plan→Events/Meals, Exporte) | **Übernehmen** | JournalOS-Sprachpipeline + Import |
| `repeats.ts` (wiederkehrende Termine) | **Übernehmen** | modules/calendar |
| `date.ts` | **Übernehmen** | shared |
| `sleepCoach.ts`, `mobility.ts`, `notifications.ts` | **Übernehmen** | HealthOS / Core-Benachrichtigungen |
| `store.ts` (mutate/emit/Persistenz) | **Ersetzen** | Server-API + `useSyncExternalStore`-Cache-Bridge bleibt als UI-Muster, aber Quelle wird die API |
| `aiStorage.ts` | **Ersetzen** | DB-Tabellen `imports` im Backend |

## 4. Screens (app/)

| Screen | Entscheidung |
|---|---|
| `(tabs)/index` Dashboard "Heute" | **Übernehmen** → wird LifeOS-Heute-Screen |
| `(tabs)/calendar` + `timetable` | **Übernehmen** → CalendarOS |
| `(tabs)/training` + `strength` + `progress` | **Übernehmen** → AthleticOS |
| `(tabs)/stats` | **Überarbeiten** → Jahres-Dashboard mit Heatmaps |
| `(tabs)/profile` | **Überarbeiten** → Core-Einstellungen |
| `recovery` | **Übernehmen** → HealthOS |
| `nutrition` | **Übernehmen** |
| `ai-coach` (Garmin/Import) | **Überarbeiten** → zentraler Import-Bereich im Core |
| `plan-studio` | **Entfernen** (ARCHITECTURE.md sagt selbst: wird von ai-coach abgelöst) |

## 5. Technische Schwachstellen (laut eigener ARCHITECTURE.md, „Offen")

- Kein Backend → Garmin-Live-Sync, OAuth, Notifications-Modul fehlen
- Alles in einem AsyncStorage-Blob → keine Abfragen, keine Mehrgeräte-Sync
- Kein Benutzerverwaltung, keine Berechtigungen
- Dashboard/Stats ohne Heatmap, nur Einzeltag

## 6. Fazit

Das Datenmodell und die Logik-Module sind exakt die Richtige Basis und werden
fast vollständig übernommen. Neu gebaut werden: die Persistenz-Schicht
(SQLAlchemy + REST + Sync), die Benutzerverwaltung und das Analytics-Layer.
Das UI (Theme `saniStyle`, `ui.tsx`) wird als RN-Komponentenbibliothek direkt
in `apps/mobile` weiterverwendet.
