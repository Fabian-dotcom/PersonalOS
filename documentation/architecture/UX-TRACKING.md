# Tracking and input rules

## Registry as the source of truth

`messdaten.csv` owns the capture frequency, priority, and capture mode for named metrics. `registry/registry.json` keeps the stable metric IDs, category, unit, source permissions, structured input definition, and aliases. The sync script fails when a named CSV row has no registry mapping or when duplicate rows disagree.

The 238 named rows are tracked. Empty CSV rows are placeholders and do not become metrics. A metric is enabled when it has a named CSV row or is an explicitly defined automatic integration metric.

## Input components

The app renders the registry's `input_component` through `MetricInput`:

- Boolean: two explicit choices.
- Rating: a bounded scale with low and high labels.
- Time: a time stepper, distinct from elapsed duration.
- Date: a date-formatted value.
- Duration and numeric values: numeric keyboard and unit.
- Enum: choice chips, with optional custom answer.
- Structured reflection: named fields, with optional free text.
- Automatic/computed: read-only and never asked in a manual check-in.

Free text is kept as text. It is not inferred into a comparable numeric value. The two missed-tracking reasons use predefined choices and allow a custom answer.

## Check-in flows

- Daily check-in presents daily core metrics, grouped into morning, midday, and evening sections. Values are optional. A user can skip sections, finish the check-in, and add values later.
- Weekly, monthly, and quarterly reviews select only enabled manual metrics with the matching registry frequency. Each answer saves as it is entered; skipped values remain missing.
- All metrics is the searchable path for individual manual entries and uses the same input component as the check-in flows.
- Imported values stay attributed to their source and are not requested a second time.

Missing values are never written as zero. A skipped day remains missing in analytics.

## Widgets

Widgets are compact, state-aware entry points. They show one time-window-relevant primary value, the daily check-in status, and a single main action. They update after app data changes and when the morning/midday/evening window changes. Widget render functions declare the values and helpers they use inside their isolated widget scope.

## Integrations

Garmin is the primary wearable source and imports must validate against the registry, preserve the Garmin local calendar date, and be idempotent by source/date/metric. Credentials stay on the server. Strava history uses a file import so the app does not depend on creating a Strava API application.
