# LifeOS 2027 – Verbindliches Tracking-Schema v1.0

Stand: 30.12.2026 · Gilt für alle `*-OS`-Module. Änderungen nur mit Versionsbump.

## Architektur

```
apps/web          LifeOS Zentrale (Check-in, Dashboard, Modul-Hub)
apps/athleticos   Sport & Training
apps/financeos    Einnahmen/Ausgaben
apps/focusos      Zeitblöcke & Fokus
apps/learnos      Lernen & Bildung
apps/journalos    Reflexion & Texte
apps/projectos    Projekte
apps/healthdash   Gesundheitsübersicht
server            FastAPI + SQLite (Datei: data/lifeos.db)
packages/shared   Tracking-Schema als TypeScript + JSON (Single Source of Truth)
```

Alle Module nutzen dieselbe REST-API (`http://localhost:8000`) und dieselbe
SQLite-Datenbank. Module sind eigenständige Vite-Apps im Unterordner – sie
können später problemlos zu einem Monolithen zusammengeführt werden, da
Datenmodell und API identisch sind.

## Datenprinzipien

1. **Ein universeller Log-Datensatz** (`entries`): jede Messung = eine Zeile.
2. **Datentypen:** `daily` (jeden Tag), `event` (bei Vorkommnis), `automatic` (Import).
3. **Wertstatus:** `recorded` / `not_recorded` / `not_available` / `not_applicable`.
4. **Objektiv vs. subjektiv** werden getrennt gespeichert (z. B. `sleep_quality_subj` vs. Garmin-Score).
5. **Kein künstlicher Gesamtscore** über alle Lebensbereiche.
6. Jeder Eintrag: `id`, `category`, `metric`, `value`, `unit`, `source`, `timestamp`, `created_at`, `updated_at`, `confidence` (bestätigt/unbestätigt – für Sprachinput).

## Metriken (Auszug – vollständige Liste in `packages/shared/schema.json`)

| Kategorie    | Metrik                            | Typ       | Einheit        |
| ------------ | --------------------------------- | --------- | -------------- |
| sleep        | sleep_quality_subj                | daily     | 1–5            |
| sleep        | bedtime / wake_time               | daily     | time           |
| health       | resting_hr, steps, hrv            | automatic | bpm, count, ms |
| fitness      | workout_done                      | event     | bool           |
| school       | school_attended, grades           | event     | bool, note     |
| productivity | programming_minutes, work_minutes | daily     | min            |
| time         | time_blocks                       | daily     | blocks         |
| finance      | income / expense                  | event     | EUR            |
| nutrition    | water_ml, meals_logged            | daily     | ml, bool       |
| leisure      | gaming_minutes, social_minutes    | daily     | min            |
| digital      | pc_minutes, phone_minutes         | automatic | min            |
| growth       | learned_today                     | daily     | text           |
| social       | time_with_friends                 | daily     | min            |
| mood         | mood, energy, stress              | daily     | 1–5            |
| location     | place_of_day                      | daily     | text           |
| goals        | goal progress                     | event     | %              |
