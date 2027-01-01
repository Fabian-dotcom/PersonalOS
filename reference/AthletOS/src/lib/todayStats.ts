/** Tageswerte aus den Messwerten (entries) – gemeinsame Basis für Tracken & Heute. */
import { addDays, iso } from "./date";

export type DayValues = {
  date: string;
  sleep: number | null;      // Stunden
  bedtime: string | null;    // "HH:MM"
  wake: string | null;
  mood: number | null;
  energy: number | null;
  water: number | null;      // ml
  learning: number | null;   // min
};

function lastValue(entries: any[], date: string, metric: string): any {
  const hits = entries.filter((e) => e.date === date && e.metric === metric);
  return hits.length ? hits[hits.length - 1].value : undefined;
}

function num(v: any): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function dayValues(entries: any[], date: string): DayValues {
  const sleep = num(lastValue(entries, date, "sleep_duration"));
  const mood = num(lastValue(entries, date, "mood"));
  const energy = num(lastValue(entries, date, "energy_level"));
  const waterEntry = [...entries].reverse().find((entry) => entry.date === date && entry.metric === "water_ml");
  const rawWater = num(waterEntry?.value);
  const water = rawWater === null ? null : waterEntry?.unit === "l" ? rawWater * 1000 : rawWater;
  const learning = num(lastValue(entries, date, "study_minutes"));
  const bedtime = lastValue(entries, date, "bedtime");
  const wake = lastValue(entries, date, "wake_time");
  return {
    date,
    sleep,
    bedtime: typeof bedtime === "string" ? bedtime : null,
    wake: typeof wake === "string" ? wake : null,
    mood,
    energy,
    water,
    learning,
  };
}

export function formatHours(h: number): string {
  const total = Math.round(h * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function formatWater(ml: number): string {
  return `${(ml / 1000).toFixed(1).replace(".", ",")} l`;
}

function minutesOf(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** „↑ 0:40", „↓ 0,5", „=", „40 früher" – oder null, wenn gestern fehlt. */
export function diffLabel(key: keyof DayValues, today: DayValues, yesterday: DayValues): string | null {
  const cur = today[key];
  const prev = yesterday[key];
  if (cur === null || prev === null) return null;

  if (key === "bedtime" || key === "wake") {
    const a = minutesOf(String(cur));
    const b = minutesOf(String(prev));
    if (a === null || b === null || a === b) return a === b ? "=" : null;
    let d = a - b;
    if (d > 12 * 60) d -= 24 * 60;
    if (d < -12 * 60) d += 24 * 60;
    const abs = Math.abs(d);
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    const span = h > 0 ? `${h}:${String(m).padStart(2, "0")}` : `${m}`;
    return d < 0 ? `${span} früher` : `${span} später`;
  }

  if (key === "sleep") {
    const d = Math.round((Number(cur) - Number(prev)) * 60);
    if (d === 0) return "=";
    return `${d > 0 ? "↑" : "↓"} ${formatHours(Math.abs(d) / 60)}`;
  }

  if (key === "water") {
    const d = (Number(cur) - Number(prev)) / 1000;
    if (Math.abs(d) < 0.05) return "=";
    return `${d > 0 ? "↑" : "↓"} ${Math.abs(d).toFixed(1).replace(".", ",")}`;
  }

  const d = Number(cur) - Number(prev);
  if (d === 0) return "=";
  return `${d > 0 ? "↑" : "↓"} ${Math.abs(d).toLocaleString("de-DE")}`;
}

export function displayValue(key: keyof DayValues, v: DayValues): string {
  switch (key) {
    case "sleep":
      return v.sleep === null ? "—" : formatHours(v.sleep);
    case "bedtime":
      return v.bedtime ?? "—";
    case "wake":
      return v.wake ?? "—";
    case "water":
      return v.water === null ? "—" : formatWater(v.water);
    case "learning":
      return v.learning === null ? "—" : `${Math.round(v.learning)}`;
    case "mood":
    case "energy":
      return v[key] === null ? "—" : `${v[key]}`;
    default:
      return "—";
  }
}

/** Letzte 7 Tage (ältester zuerst), fehlende Tage = null (Lücke, keine 0). */
export function last7Days(entries: any[]): DayValues[] {
  const out: DayValues[] = [];
  for (let i = 6; i >= 0; i--) {
    out.push(dayValues(entries, iso(addDays(new Date(), -i))));
  }
  return out;
}
