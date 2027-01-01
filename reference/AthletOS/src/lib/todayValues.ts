/**
 * Gemeinsame Tageswerte – EINZIGE Stelle, an der aus den gespeicherten
 * Messwerten (entries) Tageskennzahlen gelesen werden.
 *
 * Regeln:
 *  - Werte kommen ausschließlich aus `entries` (Registry-Metriken), nie aus
 *    einem zweiten, getrennten Store wie `db.sleep`/`db.recovery`.
 *  - Legacy-IDs werden über die Registry-Aliase aufgelöst.
 *  - Einheit wird berücksichtigt: `water` in ml (alt) oder l (Wasser-Tipp).
 *  - Skalen: 1–10 (Registry) und 1–5 (alte Einträge) werden unverändert
 *    angezeigt; keine stille Umrechnung.
 */
import { addDays, iso } from "./date";

export type DaySummary = {
  date: string;
  sleep: number | null;      // Stunden
  bedtime: string | null;    // "HH:MM"
  wake: string | null;
  mood: number | null;
  energy: number | null;
  water: number | null;      // ml
  learning: number | null;   // min
  training: number | null;   // min
};

/** Alle Einträge eines Tages für eine Metrik (Alias aufgelöst). */
export function entriesFor(entries: any[], date: string, metric: string): any[] {
  return entries.filter((e) => e.date === date && e.metric === metric);
}

function latest(entries: any[], date: string, metric: string): any {
  const hits = entriesFor(entries, date, metric);
  return hits.length ? hits[hits.length - 1] : undefined;
}

function num(v: any): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function daySummary(entries: any[], date: string): DaySummary {
  const sleep = num(latest(entries, date, "sleep_duration")?.value);
  const mood = num(latest(entries, date, "mood")?.value);
  const energy = num(latest(entries, date, "energy_level")?.value);
  const learning = num(latest(entries, date, "study_minutes")?.value);

  // Wasser: ältere Einträge in ml, Tipp-Einträge in l → immer in ml rechnen.
  const waterHits = entriesFor(entries, date, "water_ml");
  let water: number | null = null;
  for (const e of waterHits) {
    const n = num(e.value);
    if (n === null) continue;
    const ml = e.unit === "l" ? n * 1000 : n;
    water = ml;
  }

  const bed = latest(entries, date, "bedtime")?.value;
  const wake = latest(entries, date, "wake_time")?.value;
  const training = num(latest(entries, date, "workout_minutes")?.value);

  return {
    date,
    sleep,
    bedtime: typeof bed === "string" ? bed : null,
    wake: typeof wake === "string" ? wake : null,
    mood,
    energy,
    water,
    learning,
    training,
  };
}

export function formatSleep(h: number): string {
  const total = Math.round(h * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function formatVolume(ml: number): string {
  return `${(ml / 1000).toFixed(1).replace(".", ",")} l`;
}

/** Tageswerte der letzten n Tage (ältester zuerst). */
export function daysRange(entries: any[], n: number): DaySummary[] {
  const out: DaySummary[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(daySummary(entries, iso(addDays(new Date(), -i))));
  return out;
}

/** Ist der Tages-Check-in für diesen Tag abgeschlossen? (AsyncStorage-Marker) */
export const DAILY_DONE_KEY = (date: string) => `personalos.review.done.daily.${date}`;
