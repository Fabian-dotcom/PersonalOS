/**
 * ChatGPT-Vorlagen für PersonalOS.
 *
 * Jede Vorlage enthält:
 *  - eine kurze Erklärung für dich,
 *  - einen fertigen Prompt, den du in ChatGPT einfügst,
 *  - die genaue JSON-Struktur (Layout), die PersonalOS beim Import erwartet.
 *
 * So kann ChatGPT Antworten liefern, die der Import (src/lib/aiBridge.ts)
 * direkt versteht – Training, Ernährung, Wochenplan und Reviews.
 */

export type AiTemplate = {
  id: string;
  title: string;
  hint: string;
  /** Prompt, den der Nutzer in ChatGPT einfügt (enthält das erwartete Layout). */
  prompt: string;
};

const TRAINING_SCHEMA = `{
  "format": "athletic-os",
  "version": 1,
  "type": "training_plan",
  "name": "Push Pull Legs – 6 Wochen",
  "weeks": 6,
  "sessions": [
    {
      "day": "Montag",
      "title": "Push",
      "exercises": [
        { "name": "Bankdrücken", "sets": 4, "reps": "6-8", "weight": 60, "rest_sec": 120 }
      ]
    }
  ],
  "notes": "Optionale Hinweise"
}`;

const MEAL_SCHEMA = `{
  "format": "athletic-os",
  "version": 1,
  "type": "meal_plan",
  "name": "Woche 1",
  "days": [
    {
      "day": "Montag",
      "meals": [
        { "slot": "breakfast", "title": "Haferflocken mit Beeren", "calories": 420 },
        { "slot": "lunch", "title": "Hähnchen mit Reis", "calories": 650 },
        { "slot": "dinner", "title": "Lachs mit Gemüse", "calories": 600 }
      ]
    }
  ]
}`;

const WEEK_SCHEMA = `{
  "format": "athletic-os",
  "version": 1,
  "type": "weekly_schedule",
  "name": "Woche 1",
  "events": [
    {
      "title": "Lerneinheit Mathe",
      "start": "2027-01-05T16:00",
      "end": "2027-01-05T17:00",
      "category": "school",
      "flexible": true,
      "priority": "normal"
    }
  ]
}`;

export const AI_TEMPLATES: AiTemplate[] = [
  {
    id: "training_plan",
    title: "Trainingsplan erstellen",
    hint: "ChatGPT erstellt einen Plan im Format, das PersonalOS importieren kann.",
    prompt: `Du bist mein Trainingscoach und erstellst einen Trainingsplan für PersonalOS.

Meine Ziele und Rahmenbedingungen:
- Ziel: <z. B. Kraft aufbauen, 5 km schneller laufen>
- verfügbare Tage pro Woche: <z. B. 4>
- Equipment: <z. B. Hanteln, Bank, Laufband>
- Erfahrung: <Anfänger / Fortgeschritten>
- letzte Leistungen: <z. B. Bankdrücken 60 kg x 8>

Antworte ausschließlich mit einem JSON-Objekt nach genau diesem Layout, ohne Erklärtext davor oder danach:

${TRAINING_SCHEMA}

Regeln: genau eine Sitzung pro Trainingstag, Übungen mit name, sets, reps, weight (kg, 0 = Körpergewicht), rest_sec.`,
  },
  {
    id: "meal_plan",
    title: "Ernährungsplan erstellen",
    hint: "Wochenplan für Mahlzeiten im Import-Format.",
    prompt: `Du bist mein Ernährungsberater und erstellst einen Wochen-Mealplan für PersonalOS.

Rahmenbedingungen:
- tägliche Kalorien: <z. B. 2400 kcal>
- Eiweiß: <z. B. 150 g>
- Ernährungsstil: <z. B. einfach, vegetarisch, kein Fisch>
- Einkaufsmöglichkeiten: <z. B. Supermarkt>

Antworte ausschließlich mit einem JSON-Objekt nach genau diesem Layout:

${MEAL_SCHEMA}

Regeln: slots sind breakfast, lunch, dinner, snack. Pro Tag mindestens drei Mahlzeiten mit title und calories.`,
  },
  {
    id: "weekly_schedule",
    title: "Wochenplan erstellen",
    hint: "Termine und Lernblöcke für die kommende Woche.",
    prompt: `Du bist mein Wochenplaner und erstellst eine Woche Termine für PersonalOS.

Rahmenbedingungen:
- feste Termine: <z. B. Schule Mo–Fr 07:55–13:00>
- Ziele der Woche: <z. B. 3 Lerneinheiten Mathe, 2x Training>
- freie Zeiten: <z. B. abends ab 17:00>
- Pflanzen: <z. B. 10h Schlaf, 1h Pause pro Tag>

Antworte ausschließlich mit einem JSON-Objekt nach genau diesem Layout:

${WEEK_SCHEMA}

Regeln: category ist eine von school, sport, strength, run, rowing, sprint, nutrition, sleep, project, leisure, other. priority ist low, normal oder high. flexible: true für verschiebbare Termine.`,
  },
  {
    id: "weekly_review",
    title: "Wochenrückblick auswerten",
    hint: "ChatGPT analysiert deine Woche und schlägt nächste Schritte vor.",
    prompt: `Du bist mein PersonalOS-Coach. Ich gebe dir meine Wochenübersicht als JSON.
Analysiere sie kurz und gib mir:
1. drei Beobachtungen (mit Zahlen belegt),
2. zwei konkrete Vorschläge für nächste Woche,
3. eine Frage, die ich mir stellen sollte.

Daten:
<Hier den Export „Wochenübersicht“ oder „Vollständiges Profil“ aus PersonalOS einfügen>`,
  },
  {
    id: "monthly_review",
    title: "Monatsreview auswerten",
    hint: "Entwicklungen über den Monat zusammengefasst.",
    prompt: `Du bist mein PersonalOS-Coach. Ich gebe dir meine Daten des letzten Monats als JSON.
Erstelle eine Monatsauswertung mit:
1. Was sich verbessert hat (Zahlen),
2. Was sich verschlechtert hat (Zahlen),
3. Welche Bereiche ich mit Fokus angehen sollte,
4. drei realistische Ziele für nächsten Monat.

Daten:
<Hier den Export „Vollständiges Profil“ aus PersonalOS einfügen>`,
  },
  {
    id: "tracking_plan",
    title: "Tracking-Fragen vorbereiten",
    hint: "ChatGPT schlägt dir Fragebögen für Daily/Weekly/Monthly vor.",
    prompt: `Du bist mein Personal-OS-Designer. Ich möchte weitere Dinge tracken.
Meine Lebensbereiche: <z. B. Schlaf, Schule, Training, Geld, Beziehungen>.

Erstelle für jeden Bereich je drei Fragen für:
- täglich (kurz, eine Antwort in 5 Sekunden),
- wöchentlich (Rückblick, 1–2 Fragen),
- monatlich (Entwicklung, 2–3 Fragen).

Format pro Frage: Antworttyp (Skala 1–10, Ja/Nein, Auswahl, Zahl, Freitext) + Vorschlag, wie ich sie mit den vorhandenen Messwerten vergleichen kann.`,
  },
  {
    id: "sleep_plan",
    title: "Schlaf-Rhythmus planen",
    hint: "ChatGPT hilft, Schlafenszeit und Aufstehzeit zu optimieren.",
    prompt: `Du bist mein Schlafcoach. Meine aktuellen Zeiten: Ins Bett <HH:MM>, Aufstehen <HH:MM>.
Mein Schlafziel: <z. B. 8 Stunden>. Mein Alltag: <z. B. Schule ab 07:55>.

Gib mir:
1. eine empfohlene Ins-Bett-Zeit und Aufstehzeit (mit Begründung),
2. eine kleine Gewohnheit vor dem Schlafen,
3. worauf ich morgens achten soll.`,
  },
];

/** Alle Vorlagen als ein Nachrichtentext (zum Teilen). */
export function templatesAsText(ids?: string[]): string {
  const list = ids?.length ? AI_TEMPLATES.filter((t) => ids.includes(t.id)) : AI_TEMPLATES;
  return list
    .map((t) => `# ${t.title}\n${t.hint}\n\n${t.prompt}`)
    .join("\n\n====================\n\n");
}
