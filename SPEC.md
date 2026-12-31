# SPEC – Tracking-Schema & Data Registry (v2.0)

> **Architektur:** siehe [`documentation/architecture/ARCHITECTURE.md`](documentation/architecture/ARCHITECTURE.md) (verbindlich, v3).
> Diese Datei definiert das **Tracking-Schema 2027** und die **Data Registry**.

Stand: 30.12.2026 · v2.0 · Änderungen nur mit Versionsbump.

## Datenprinzipien (unveränderlich)

1. **Ein universeller Log** (`entries`): jede Messung = eine Zeile.
2. **Datentypen:** `daily` (jeden Tag), `event` (bei Vorkommnis), `automatic` (Import).
3. **Wertstatus:** `recorded` / `not_recorded` / `not_available` / `not_applicable`.
4. **Objektiv vs. subjektiv** getrennt (z. B. `sleep_quality_subj` vs. `garmin_sleep_score`).
5. **Kein künstlicher Gesamtscore** über alle Lebensbereiche.
6. Jeder Entry: `id, category, metric, value, unit, source, timestamp, created_at, updated_at, revision, confidence`.
7. **Registry-Pflicht:** nur registrierte Metriken werden gespeichert (Validierung im Backend).

## Data Registry

Zentrale Definition jeder Tracking-Variable: `registry/registry.json`.
Neue Datenquelle ⇒ nur `sources` der Variable erweitern; die Variable selbst
bleibt stabil → vergleichbare Jahresstatistiken (z. B. Schritte Januar manuell,
ab März Garmin, ein Metrik-Stream).

```json
{
  "id": "sleep_quality_subjective",
  "category": "sleep",
  "name": "Subjektive Schlafqualität",
  "type": "integer",
  "unit": "scale_1_5",
  "frequency": "daily",
  "priority": "core",
  "sources": ["manual"],
  "enabled": true
}
```

## Kategorien & Variablen 2027 (vollständig registriert in registry.json)

| Kategorie | Variablen (Auszug) | Priorität |
|---|---|---|
| sleep | bedtime, wake_time, sleep_duration, at_home, own_bed, sleep_quality_subj, morning_recovery, woke_up_night, day_nap, garmin_sleep_score | core + later(Garmin) |
| health | resting_hr, steps, distance_km, hrv, wellbeing, energy_level, sick_day, complaints | core + later |
| fitness | workout_done, workout_type, workout_minutes, workout_intensity_subj, recovery_subj, run_km, training_sets | core |
| school | school_attended, school_minutes, missed_lessons, homework_done, exam_taken, grade, study_minutes, programming_minutes, new_tech_learned, reading_minutes | core |
| productivity | work_minutes, project_minutes, tasks_done, day_goals_met, productivity_subj, distractions | core |
| time | time_blocks, calendar_events | core + later |
| finance | income, expense, income_source, expense_category | core |
| nutrition | meals_logged, breakfast, lunch, dinner, snacks, water_ml, post_meal_wellbeing | core |
| leisure | gaming_minutes, media_minutes, social_media_minutes, friends_time, trips, planned_leisure | core |
| digital | pc_minutes, phone_minutes, app_minutes | later (PC-Timer) |
| growth | learned_today, books_pages, challenges, new_skills | core |
| social | family_minutes, friends_minutes, social_events, new_people | core |
| mood | mood, stress, energy, wellbeing_mood, reflection | core |
| location | place_of_day, place_slept, out_and_about | core |
| goals | goal_progress, goal_achieved | core |

**Keine nachträglichen Lücken:** alle Variablen sind vor dem 01.01.2027
registriert. Metriken mit `priority: later` werden automatisch erfasst, sobald
die Quelle existiert (Garmin ab März), und sind ab Tag 1 im Schema – die
Statistiken sind dadurch durchgängig vergleichbar.
