  /**
 * Anzeige-Helfer für Tageswerte (Tracken / Heute / Widget).
 * Die eigentlichen Werte kommen aus `todayValues.ts` – eine einzige Quelle.
 */
import { addDays, iso } from "./date";
import { daySummary, formatSleep, formatVolume, type DaySummary } from "./todayValues";

export type DayValues = DaySummary;

export type DayRowKey = keyof Pick<DaySummary, "sleep" | "bedtime" | "wake" | "mood" | "energy" | "water" | "learning">;

export function dayValues(entries: any[], date: string): DayValues {
  return daySummary(entries, date);
}

export function formatHours(h: number): string {
  return formatSleep(h);
}

export function formatWater(ml: number): string {
  return formatVolume(ml);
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
    case "training":
      return v.training === null ? "—" : `${Math.round(v.training)}`;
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
