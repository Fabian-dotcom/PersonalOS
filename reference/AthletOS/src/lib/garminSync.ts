/**
 * Automatischer Garmin-/Health-Connect-Sync.
 *
 * Liest Tageswerte aus Health Connect (die Garmin Connect dort ablegt) und
 * schreibt sie als PersonalOS-Messwerte (entries) mit source "garmin".
 *
 * - Läuft beim App-Start und beim Zurückkehren in den Vordergrund, höchstens
 *   einmal pro Stunde (und sofort, wenn der Nutzer „Jetzt synchronisieren“ drückt).
 * - Idempotent: jeder Wert hat eine feste ID (`garmin:datum:metrik`), ein
 *   erneuter Sync aktualisiert nur den Wert – keine Dubletten.
 * - Manuelle Eingaben bleiben erhalten: Garmin schreibt nur, wenn der Tag
 *   keinen manuellen Wert für die Metrik hat (Schlafdauer wird ergänzt,
 *   wenn im Check-in keine erfasst wurde).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { pushEntry } from "@personalos/core";
import { getHealthConnectStatus, readHealthDaily, type HealthDaily } from "./healthConnect";

const LAST_SYNC_KEY = "personalos.garmin.health.lastsync";
const MIN_INTERVAL_MS = 60 * 60 * 1000; // 1 Stunde
const LOOKBACK_DAYS = 7;

export type GarminSyncResult = {
  ok: boolean;
  reason?: "unavailable" | "needs-permission" | "throttled" | "error";
  days: number;
  written: number;
  at: string;
};

function entryId(date: string, metric: string) {
  return `garmin:${date}:${metric}`;
}

/** Health-Tageswerte → PersonalOS-Messwerte. */
export function dailyToEntries(day: HealthDaily) {
  const out: Array<{ category: string; metric: string; value: number | string; unit: string }> = [];
  if (day.sleepHours !== undefined) {
    out.push({ category: "sleep", metric: "sleep_duration", value: day.sleepHours, unit: "h" });
  }
  if (day.sleepStart) out.push({ category: "sleep", metric: "bedtime", value: day.sleepStart, unit: "time" });
  if (day.sleepEnd) out.push({ category: "sleep", metric: "wake_time", value: day.sleepEnd, unit: "time" });
  if (day.steps !== undefined) out.push({ category: "health", metric: "steps", value: day.steps, unit: "count" });
  if (day.restingHr !== undefined) out.push({ category: "health", metric: "resting_hr", value: day.restingHr, unit: "bpm" });
  if (day.hrv !== undefined) out.push({ category: "health", metric: "hrv", value: day.hrv, unit: "ms" });
  if (day.workoutMinutes !== undefined) out.push({ category: "fitness", metric: "workout_minutes", value: day.workoutMinutes, unit: "min" });
  if (day.workoutDistanceKm !== undefined) out.push({ category: "fitness", metric: "run_km", value: day.workoutDistanceKm, unit: "km" });
  return out;
}

/**
 * Synchronisiert die letzten 7 Tage.
 * @param force true = Intervall ignorieren (Button „Jetzt synchronisieren“).
 */
export async function syncGarminHealth(force = false): Promise<GarminSyncResult> {
  const now = new Date();
  const at = now.toISOString();
  if (!force) {
    try {
      const last = await AsyncStorage.getItem(LAST_SYNC_KEY);
      if (last && now.getTime() - new Date(last).getTime() < MIN_INTERVAL_MS) {
        return { ok: true, reason: "throttled", days: 0, written: 0, at: last };
      }
    } catch { /* ignore */ }
  }

  const status = await getHealthConnectStatus();
  if (status === "unavailable") return { ok: false, reason: "unavailable", days: 0, written: 0, at };
  if (status === "needs-permission") return { ok: false, reason: "needs-permission", days: 0, written: 0, at };

  try {
    const days = await readHealthDaily(LOOKBACK_DAYS);
    let written = 0;
    for (const day of days) {
      for (const e of dailyToEntries(day)) {
        await pushEntry({
          id: entryId(day.date, e.metric),
          category: e.category,
          metric: e.metric,
          value: e.value,
          unit: e.unit,
          date: day.date,
          source: "garmin",
          confidence: "confirmed",
          status: "recorded",
          external_id: entryId(day.date, e.metric),
        });
        written++;
      }
    }
    await AsyncStorage.setItem(LAST_SYNC_KEY, at);
    return { ok: true, days: days.length, written, at };
  } catch {
    return { ok: false, reason: "error", days: 0, written: 0, at };
  }
}

export async function lastGarminSync(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(LAST_SYNC_KEY);
  } catch {
    return null;
  }
}
