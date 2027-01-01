/**
 * Schlaf – EINE Stelle für Datum, Zeiten und Dauer.
 *
 * Regeln:
 *  - Eine Nacht wird mit einem Datum (der Tag, an dem man aufsteht) + Ins-Bett-Zeit + Aufstehzeit beschrieben.
 *  - Ist die Aufstehzeit früher/ gleich der Ins-Bett-Zeit (z. B. 23:00 → 07:00), liegt das Einschlafen am Vortag.
 *  - Die Schlafdauer wird immer berechnet – nie eingegeben.
 *  - Gespeichert werden drei Messwerte (bedtime, wake_time, sleep_duration) mit demselben Datum.
 */
import { addDays, iso, parseISO } from "./date";

export type SleepInput = {
  date: string;      // ISO-Datum des Aufstehtags
  bedtime: string;   // "HH:MM"
  wake: string;      // "HH:MM"
};

export function parseTime(value: string | undefined | null, fallback: [number, number]): [number, number] {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value ?? "");
  if (!m) return fallback;
  return [
    Math.min(23, Math.max(0, Number(m[1]))),
    Math.min(59, Math.max(0, Number(m[2]))),
  ];
}

export const formatTime = (t: [number, number]) => `${String(t[0]).padStart(2, "0")}:${String(t[1]).padStart(2, "0")}`;

/**
 * Schlafdauer in Minuten zwischen Bett- und Aufstehzeit.
 * Geht über Mitternacht (23:00 → 07:00 = 8h). Bei gleicher Uhrzeit gilt 24h (unwahrscheinlich, aber eindeutig).
 */
export function sleepMinutes(bed: [number, number], wake: [number, number]): number {
  const b = bed[0] * 60 + bed[1];
  const w = wake[0] * 60 + wake[1];
  const diff = w - b;
  if (diff > 0) return diff;
  if (diff === 0) return 24 * 60;
  return diff + 24 * 60;
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

/** Minuten einer "HH:MM"-Zeit relativ zum Datum: 01:00 nach Mitternacht = Vortag 25:00. */
export function absoluteMinutes(date: string, hhmm: string): number {
  const [h, m] = parseTime(hhmm, [0, 0]);
  const day = parseISO(date).getTime() / 86400000;
  return Math.round(day) * 1440 + h * 60 + m;
}

/**
 * Vorschlag für die nächste Nacht: das Datum ist der Aufstehtag.
 * Steht die Uhrzeit nach Mitternacht (z. B. 01:00 → 07:30) gehört das Einschlafen zum Vortag.
 */
export function bedtimeIsPreviousDay(bed: [number, number], wake: [number, number]): boolean {
  return wake[0] * 60 + wake[1] < bed[0] * 60 + bed[1];
}

/** Datum des Einschlafens zu einer Nacht. */
export function bedtimeDate(night: SleepInput): string {
  const bed = parseTime(night.bedtime, [23, 0]);
  const wake = parseTime(night.wake, [7, 0]);
  if (bedtimeIsPreviousDay(bed, wake)) return night.date;
  // Bettzeit nach dem Aufstehen am selben Tag ist unplausibel → Vortag annehmen
  return night.date;
}

export function nightDuration(night: Pick<SleepInput, "bedtime" | "wake">): { minutes: number; label: string } {
  const minutes = sleepMinutes(parseTime(night.bedtime, [23, 0]), parseTime(night.wake, [7, 0]));
  return { minutes, label: formatDuration(minutes) };
}

export function todayISO(): string {
  return iso(new Date());
}

export function yesterdayISO(): string {
  return iso(addDays(new Date(), -1));
}
