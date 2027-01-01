/**
 * Health Connect (Android) – automatische Übernahme der Garmin-Daten.
 *
 * Garmin Connect schreibt Schlaf, Schritte, Ruhepuls, HRV und Training
 * (via Uhr oder Sync) in Health Connect. PersonalOS liest sie dort aus –
 * keine JSON-Datei mehr nötig, kein manueller Import.
 *
 * Ablauf:
 *  1. Health Connect SDK prüfen / initialisieren
 *  2. Berechtigungen anfragen (Schlaf, Schritte, Ruhepuls, HRV, Aktivität)
 *  3. Daten der letzten N Tage lesen und in Tageswerte umwandeln
 *  4. Tageswerte → PersonalOS-Messwerte (entries) mit source "garmin"
 *
 * Lookback: 7 Tage beim Prüfen, Auto-Sync beim App-Start/Resume (einmal pro Stunde).
 */
import { Platform } from "react-native";

export type HealthDaily = {
  date: string;              // YYYY-MM-DD (Aufstehtag)
  steps?: number;
  restingHr?: number;
  hrv?: number;
  sleepHours?: number;
  sleepStart?: string;       // HH:MM
  sleepEnd?: string;
  workoutMinutes?: number;
  workoutDistanceKm?: number;
  calories?: number;
};

export type HealthConnectStatus = "unavailable" | "needs-permission" | "ready";

export const HEALTH_PERMISSIONS = [
  "android.permission.health.READ_SLEEP",
  "android.permission.health.READ_STEPS",
  "android.permission.health.READ_RESTING_HEART_RATE",
  "android.permission.health.READ_HEART_RATE_VARIABILITY",
  "android.permission.health.READ_EXERCISE",
  "android.permission.health.READ_DISTANCE",
  "android.permission.health.READ_ACTIVE_CALORIES_BURNED",
] as const;

type HC = typeof import("react-native-health-connect");

let cached: HC | null = null;
async function hc(): Promise<HC | null> {
  if (Platform.OS !== "android") return null;
  if (cached) return cached;
  try {
    cached = await import("react-native-health-connect");
    return cached;
  } catch {
    return null;
  }
}

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function hhmm(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Verfügbarkeit + Berechtigungsstatus prüfen (ohne Dialog). */
export async function getHealthConnectStatus(): Promise<HealthConnectStatus> {
  const mod = await hc();
  if (!mod) return "unavailable";
  try {
    const status = await mod.getSdkStatus();
    // 3 = SDK_AVAILABLE (siehe constants.SdkAvailabilityStatus)
    const ok = typeof mod.SdkAvailabilityStatus !== "undefined"
      ? status === mod.SdkAvailabilityStatus.SDK_AVAILABLE
      : status === 3;
    if (!ok) return "unavailable";
    const initialized = await mod.initialize();
    if (!initialized) return "unavailable";
    const granted = await mod.getGrantedPermissions();
    const haveAll = HEALTH_PERMISSIONS.every((p) => granted.includes(p as never));
    return haveAll ? "ready" : "needs-permission";
  } catch {
    return "unavailable";
  }
}

/** Dialog anzeigen und Berechtigungen anfragen. */
export async function requestHealthPermissions(): Promise<boolean> {
  const mod = await hc();
  if (!mod) return false;
  try {
    const status = await mod.getSdkStatus();
    const ok = typeof mod.SdkAvailabilityStatus !== "undefined"
      ? status === mod.SdkAvailabilityStatus.SDK_AVAILABLE
      : status === 3;
    if (!ok) return false;
    await mod.initialize();
    const granted = await mod.requestPermission([...HEALTH_PERMISSIONS] as never);
    return HEALTH_PERMISSIONS.every((p) => granted.includes(p as never));
  } catch {
    return false;
  }
}

/**
 * Tageswerte der letzten `days` Tage aus Health Connect lesen.
 * Alte Tage werden nicht überschrieben: es werden alle Records im Zeitraum geliefert.
 */
export async function readHealthDaily(days = 7): Promise<HealthDaily[]> {
  const mod = await hc();
  if (!mod) return [];
  const now = new Date();
  const start = new Date(now.getTime() - days * 86400000);
  const filter = { operator: "between" as const, startTime: start.toISOString(), endTime: now.toISOString() };
  const byDate = new Map<string, HealthDaily>();
  const get = (date: string) => {
    let entry = byDate.get(date);
    if (!entry) {
      entry = { date };
      byDate.set(date, entry);
    }
    return entry;
  };

  // Schlaf: eine Session = eine Nacht; Datum = Aufwachtag
  try {
    const sleep = await mod.readRecords("SleepSession", { timeRangeFilter: filter });
    for (const rec of sleep.records ?? []) {
      const end = new Date(rec.endTime);
      const startD = new Date(rec.startTime);
      const date = isoDate(end);
      const hours = (end.getTime() - startD.getTime()) / 3600000;
      if (!(hours > 0) || hours > 24) continue;
      const entry = get(date);
      if (entry.sleepHours === undefined || hours > entry.sleepHours) {
        entry.sleepHours = Math.round(hours * 100) / 100;
        entry.sleepStart = hhmm(rec.startTime);
        entry.sleepEnd = hhmm(rec.endTime);
      }
    }
  } catch { /* keine Berechtigung/Daten */ }

  // Schritte: Summe pro Tag
  try {
    const steps = await mod.readRecords("Steps", { timeRangeFilter: filter });
    for (const rec of steps.records ?? []) {
      const date = isoDate(new Date(rec.endTime));
      get(date).steps = (get(date).steps ?? 0) + rec.count;
    }
  } catch { }

  // Ruhepuls: Mittelwert pro Tag
  try {
    const rhr = await mod.readRecords("RestingHeartRate", { timeRangeFilter: filter });
    for (const rec of rhr.records ?? []) {
      const date = isoDate(new Date(rec.time));
      const entry = get(date);
      entry.restingHr = Math.round(rec.beatsPerMinute);
    }
  } catch { }

  // HRV: Mittelwert pro Tag
  try {
    const hrv = await mod.readRecords("HeartRateVariabilityRmssd", { timeRangeFilter: filter });
    const sums: Record<string, { sum: number; n: number }> = {};
    for (const rec of hrv.records ?? []) {
      const date = isoDate(new Date(rec.time));
      sums[date] ??= { sum: 0, n: 0 };
      sums[date].sum += rec.heartRateVariabilityMillis;
      sums[date].n++;
    }
    for (const [date, v] of Object.entries(sums)) get(date).hrv = Math.round(v.sum / v.n);
  } catch { }

  // Training: Minuten + Distanz pro Tag (Ausdauer-Einheiten)
  try {
    const ex = await mod.readRecords("ExerciseSession", { timeRangeFilter: filter });
    for (const rec of ex.records ?? []) {
      const date = isoDate(new Date(rec.startTime));
      const minutes = (new Date(rec.endTime).getTime() - new Date(rec.startTime).getTime()) / 60000;
      if (!(minutes > 0)) continue;
      const entry = get(date);
      entry.workoutMinutes = (entry.workoutMinutes ?? 0) + Math.round(minutes);
    }
  } catch { }

  try {
    const dist = await mod.readRecords("Distance", { timeRangeFilter: filter });
    for (const rec of dist.records ?? []) {
      const date = isoDate(new Date(rec.endTime));
      const km = rec.distance?.inKilometers ?? 0;
      if (km > 0) get(date).workoutDistanceKm = (get(date).workoutDistanceKm ?? 0) + Math.round(km * 100) / 100;
    }
  } catch { }

  try {
    const cal = await mod.readRecords("ActiveCaloriesBurned", { timeRangeFilter: filter });
    for (const rec of cal.records ?? []) {
      const date = isoDate(new Date(rec.endTime));
      const kcal = rec.energy?.inKilocalories ?? 0;
      if (kcal > 0) get(date).calories = (get(date).calories ?? 0) + Math.round(kcal);
    }
  } catch { }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Öffnet die Health-Connect-Einstellungen der App. */
export function openHealthConnectSettings() {
  void hc().then((mod) => {
    try { mod?.openHealthConnectSettings(); } catch { }
  });
}
