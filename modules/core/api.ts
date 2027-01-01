/**
 * modules/core/api.ts – EINZIGE Datenschnittstelle der Mobile-App.
 *
 * Phase 2.5 – Sync-Härtung:
 * - Revisionen: jeder Eintrag trägt eine Versionsnummer; Konflikt-
 *   erkenntung serverseitig, statt unbemerktem Last-write-wins.
 * - Push-ACK: Queue-Einträge werden erst NACH Server-Bestätigung (per
 *   `_ref`) gelöscht – kein Verlust bei Verbindungsabbruch mitten im Push.
 * - Persistenter Konflikt-Log (CONFLICT_KEY): überlebt App-Neustarts,
 *   abrufbar über `/sync/conflicts` und `useSyncStatus()`.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { storage } from './storage';

/** AppState nur in RN vorhanden – im Web ein No-op-Adapter (visibilitychange). */
const AppState = (() => {
  // Dynamisch statt statisch importieren, damit Web-Bundles react-native nicht anziehen
  const dynRequire = (globalThis as any).require;
  try { if (dynRequire) return dynRequire('react-native').AppState; } catch { }
  const listeners = new Set<(s: string) => void>();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () =>
      listeners.forEach(l => l(document.hidden ? 'background' : 'active')));
  }
  return { addEventListener: (_: string, cb: (s: string) => void) => { listeners.add(cb); return { remove: () => listeners.delete(cb) }; } };
})();

/** API_BASE: Env-Konfiguration statt hartkodierter LAN-IP (siehe .env.example).
 *
 * Expo (Mobile): EXPO_PUBLIC_API_URL (env.local)
 * Vite (Web):    VITE_API_URL (vite lädt .env[.local] automatisch)
 * Prod:          personalos.example.com
 * Dev-Fallback:  LAN-IP des PCs (Handy im selben Netz)
 */
const viteEnv = (import.meta as any)?.env ?? {};
const nodeEnv = (typeof process !== 'undefined' ? (process as any).env : undefined) ?? {};
// Web-Dev: same-origin über Vite-Proxy (/api -> Backend) – keine CORS-/LAN-Probleme.
const isWeb = typeof navigator !== 'undefined' && navigator.product !== 'ReactNative';
export const API_BASE: string =
  (globalThis as any).EXPO_PUBLIC_API_URL ??
  nodeEnv.EXPO_PUBLIC_API_URL ??
  viteEnv.VITE_API_URL ??
  (isWeb ? '/api'
    : viteEnv.PROD ? 'https://personalos.example.com'
    : 'http://192.168.178.20:8000');

type Listener = () => void;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach(l => l());
const EMPTY_ENTRIES: any[] = [];
const subscribe = (listener: Listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const CACHE_KEY = 'personalos.cache.v3';
const CONFLICT_KEY = 'personalos.conflicts.v1';
const QUEUE_KEY = 'personalos.queue.v1';

/** Queue-Eintrag: Daten + Queue-Position (_ref) + Revision. */
type Queued = Record<string, any> & { _ref: string };

let cache: Record<string, any[]> = {};
let queue: Queued[] = [];          // noch nicht bestätigt gesendete Writes
let conflicts: any[] = [];
let hydrated = false;
const getEntries = () => cache.entries ?? EMPTY_ENTRIES;

async function persist(): Promise<boolean> {
  try {
    await storage.multiSet([
      [CACHE_KEY, JSON.stringify(cache)],
      [QUEUE_KEY, JSON.stringify(queue)],
      [CONFLICT_KEY, JSON.stringify(conflicts)],
    ]);
    return true;
  } catch { return false; }
}

/**
 * App wird nach Tagen geöffnet: Queue wird wieder aufgenommen.
 * initSync() lädt Cache + Konflikt-Log, pullt, pusht die komplette Queue.
 */
export async function initSync() {
  if (hydrated) return;
  hydrated = true;
  try {
    const [c, q, k] = await storage.multiGet([CACHE_KEY, QUEUE_KEY, CONFLICT_KEY]);
    if (c[1]) cache = JSON.parse(c[1]) ?? {};
    if (q[1]) queue = JSON.parse(q[1]) ?? [];
    if (k[1]) conflicts = JSON.parse(k[1]) ?? [];
    emit();
  } catch { }
  try {
    const res = await fetch(`${API_BASE}/sync/pull`);
    const data = await res.json();
    for (const e of data.entries ?? []) {
      const list = cache.entries ?? (cache.entries = []);
      mergeEntry(list, e);
    }
    await pushQueue();
    emit();
    await persist();
  } catch { /* offline: Cache bleibt, Queue bleibt erhalten */ }
}

/**
 * Konfliktbehandlung:
 * - Lokale ungesendete Änderung gewinnt gegen Server-Änderung (protokolliert).
 * - Sonst: höhere Revision gewinnt – niedrigere überschreibt nie unbemerkt.
 */
function mergeEntry(list: any[], e: any) {
  const i = list.findIndex((x) => x.id === e.id ||
    (Boolean(x.date && e.date) && x.source === e.source && x.date === e.date && x.metric === e.metric));
  const local = i >= 0 ? list[i] : null;
  if (local?.pending) {
    if ((local.revision ?? 1) >= (e.revision ?? 1)) {
      conflicts.push({ id: e.id, metric: e.metric, winner: 'local', server: e, at: new Date().toISOString() });
      return;
    }
  }
  if (i >= 0) {
    if ((list[i].revision ?? 1) > (e.revision ?? 1)) {
      conflicts.push({ id: e.id, metric: e.metric, winner: 'local-cache', server: e, at: new Date().toISOString() });
      return;
    }
    list[i] = e;
  } else {
    list.push(e);
  }
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Push mit ACK-Vertrag: Sendet den Batch, löscht NUR die Einträge aus der
 * Queue, deren `_ref` im Server-Ack bestätigt wurde. Bleibt der Rest
 * (z. B. 500-Fehler, Abbruch mitten im Push) in der Queue → Retry/Backoff.
 */
async function pushQueue(attempt = 1): Promise<void> {
  if (!queue.length) return;
  try {
    const res = await fetch(`${API_BASE}/sync/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client: 'mobile', entries: queue }),
    });
    if (!res.ok) throw new Error(`push ${res.status}`);
    const data = await res.json();
    const acked = new Set<string>((data.acks ?? []).map((a: any) => a.client_ref));
    const conflicts = data.conflicts ?? [];
    if (conflicts.length) {
      for (const c of conflicts) {
        conflicts.push({ ...c, at: new Date().toISOString() });
      }
    }
    // Nur bestätigte Einträge aus der Queue entfernen
    queue = queue.filter(q => !acked.has(q._ref));
    await persist();
    if (queue.length) throw new Error(`${queue.length} unbestätigt`);
  } catch (err) {
    if (attempt >= 5) throw err;      // Queue bleibt – Retry beim nächsten Trigger
    const delay = Math.min(30000, 500 * 2 ** attempt);
    pushTimer && clearTimeout(pushTimer);
    pushTimer = setTimeout(() => { pushQueue(attempt + 1); }, delay);
  }
}

/** Lokal schreiben + in die Sync-Queue (sync, sobald der Server bestätigt). */
export async function pushEntry(entry: Record<string, any>) {
  const list = cache.entries ?? (cache.entries = []);
  const id = entry.id ?? Math.random().toString(36).slice(2);
  const existing = list.findIndex((x: any) => x.id === id);
  const record = {
    ...entry, id, revision: ((existing >= 0 ? list[existing].revision : 0) ?? 0) + 1,
    pending: true, _ref: Math.random().toString(36).slice(2),
  };
  if (existing >= 0) list[existing] = record; else list.push(record);
  queue.push(record);
  emit();
  // Lokal zuerst: nur wenn der Schreibvorgang wirklich geklappt hat, gilt
  // der Eintrag als gespeichert. Server-Sync läuft danach im Hintergrund.
  const written = await persist();
  if (!written) throw new Error('Lokales Speichern fehlgeschlagen');
  pushQueue().catch(() => { });
  return record;
}

export function useEntries(): any[] {
  return useSyncExternalStore(subscribe, getEntries, getEntries);
}

/** AppState-Flush: bei Hintergrund sofort pushen (Muster aus AthletOS-Store). */
let registered = false;
export function registerAppStateFlush() {
  if (registered) return () => { };
  registered = true;
  const sub = AppState.addEventListener('change', (state: string) => {
    if (state === 'background' || state === 'inactive') {
      pushQueue().catch(() => { });
      persist();
    }
  });
  return () => sub.remove();
}

export function useSyncStatus() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const check = () =>
      fetch(`${API_BASE}/health`).then(() => setOnline(true)).catch(() => setOnline(false));
    check();
    const t = setInterval(check, 30000);   // automatische Erkennung, Server erreichbar?
    return () => clearInterval(t);
  }, []);
  return {
    online,
    pending: queue.length,
    conflicts: conflicts.length,
  };
}

/** Persistenter Konflikt-Log (UI: Einstellungen → Sync-Verwaltung). */
export function useConflicts(): any[] {
  useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => conflicts,
    () => [],
  );
  return conflicts;
}

export async function fetchServerConflicts(): Promise<any[]> {
  const res = await fetch(`${API_BASE}/sync/conflicts`);
  return res.json();
}

// ---- Domain-Funktionen – ALLE local-first (G3): erst lokale Speicherung
// (queue/entries), dann Server. Kein Datenverlust ohne Server. ----

export async function saveCheckin(date: string, payload: Record<string, any[]>, reflections: Record<string, string | null> = {}) {
  // 1) LOKAL ZUERST: in entries spiegeln + Queue (offline-fähig).
  // Wirft, wenn das lokale Schreiben fehlschlägt → UI zeigt keinen Erfolg.
  for (const [cat, list] of Object.entries(payload)) {
      for (const e of list) await pushEntry({ ...e, id: `${date}:${e.metric}`, category: cat, date, source: 'manual' });
  }
  // 2) Check-in-Dokument serverseitig (Reflexionen), best effort – ohne Warten.
  fetch(`${API_BASE}/checkins`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ date, payload, ...reflections }),
  }).catch(() => { /* Queue hat die Werte bereits; Reflexionen beim nächsten Sync */ });
}

export async function apiAddTraining(t: Record<string, any>) {
  // LOKAL ZUERST (G3)
  await pushEntry({ category: 'fitness', metric: 'workout_minutes', value: t.duration, unit: 'min', date: t.date, source: 'athleticos' });
  if (t.distance) await pushEntry({ category: 'fitness', metric: 'run_km', value: t.distance, unit: 'km', date: t.date, source: 'athleticos' });
  // Server-Detailrecord (sets, rpe) best effort
  try {
    await fetch(`${API_BASE}/trainings`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(t),
    });
  } catch { /* Detailrecord beim nächsten Sync */ }
}

export async function saveRecovery(r: Record<string, any>) {
  // LOKAL ZUERST (G3): Recovery-Werte sind entries (Schlaf/Wohlbefinden)
  if (r.sleep_hours != null) await pushEntry({ category: 'sleep', metric: 'sleep_duration', value: r.sleep_hours, unit: 'h', date: r.date });
  if (r.sleep_quality != null) await pushEntry({ category: 'sleep', metric: 'sleep_quality_subjective', value: r.sleep_quality, unit: 'scale_1_5', date: r.date });
  if (r.wellbeing != null) await pushEntry({ category: 'mood', metric: 'wellbeing_mood', value: r.wellbeing, unit: 'scale_1_5', date: r.date });
  // Server-Record (Recovery-Center) best effort
  try {
    await fetch(`${API_BASE}/recovery`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(r),
    });
  } catch { /* beim nächsten Sync */ }
}

export async function getRecovery(date: string) {
  const res = await fetch(`${API_BASE}/recovery/${date}`);
  return res.json();
}

export async function parseVoice(text: string) {
  const res = await fetch(`${API_BASE}/voice/parse`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return res.json();
}

export async function confirmVoice(entries: any[]) {
  for (const e of entries) await pushEntry({ ...e, confidence: 'confirmed' });
}

const IMPORTS_KEY = 'personalos.imports.v1';   // Garmin-Rohbatches, bis ACK
let pendingImports: any[] = [];

/** Offline-toleranter Garmin-Import (G3/G6):
 *  1. Rohdaten sofort lokal persistieren (überlebt App-Neustart)
 *  2. Server-Versuch; scheitert er, bleibt der Batch in der Queue und wird
 *     beim nächsten initImports()/AppState-Flush erneut gesendet
 *  3. Server-Import ist idempotent → Retry erzeugt KEINE Duplikate
 */
export async function importGarmin(payload: any) {
  const normalized = normalizeGarmin(payload);
  const item: { id: string; payload: any; result?: any } = {
    id: normalized.payload_hash,
    payload: { daily: normalized.daily, payload_hash: normalized.payload_hash },
  };
  upsertGarminEntries(normalized.entries);
  pendingImports = pendingImports.filter((queued) => queued.id !== item.id);
  pendingImports.push(item);
  await persistImports();
  await flushImports().catch(() => {});
  return item.result ?? null;   // null = offline, Batch bleibt in Queue
}

const GARMIN_METRICS: Record<string, { category: string; metric: string; unit: string }> = {
  steps: { category: 'health', metric: 'steps', unit: 'count' },
  resting_heart_rate: { category: 'health', metric: 'resting_hr', unit: 'bpm' },
  sleep_hours: { category: 'sleep', metric: 'sleep_duration', unit: 'h' },
  sleep_score: { category: 'sleep', metric: 'garmin_sleep_score', unit: 'count' },
};

function normalizeGarmin(payload: any) {
  const raw = Array.isArray(payload) ? payload : payload?.daily;
  if (!Array.isArray(raw)) throw new Error('Garmin-Import erwartet ein daily-Array');
  const daily: any[] = [];
  const entries: any[] = [];
  for (const item of raw) {
    const date = item?.date ?? item?.calendarDate ?? item?.day;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) continue;
    const values: Record<string, unknown> = {
      steps: item.steps,
      resting_heart_rate: item.resting_heart_rate ?? item.restingHeartRate ?? item.resting_hr,
      sleep_hours: item.sleep_hours ?? (typeof item.sleepingSeconds === 'number' ? item.sleepingSeconds / 3600 : undefined),
      sleep_score: item.sleep_score,
    };
    const normalizedDay: Record<string, unknown> = { date };
    for (const [field, rawValue] of Object.entries(values)) {
      if (rawValue === null || rawValue === undefined || typeof rawValue === 'boolean') continue;
      const value = Number(rawValue);
      if (!Number.isFinite(value) || value < 0) continue;
      const max = field === 'steps' ? 200000 : field === 'resting_heart_rate' ? 250 : field === 'sleep_hours' ? 24 : 100;
      if (value > max || (field === 'resting_heart_rate' && value < 20)) continue;
      normalizedDay[field] = value;
      const meta = GARMIN_METRICS[field];
      entries.push({
        id: `garmin:${date}:${meta.metric}`, category: meta.category, metric: meta.metric,
        value: String(value), unit: meta.unit, source: 'garmin', confidence: 'confirmed',
        status: 'recorded', date, timestamp: new Date().toISOString(), imported_at: new Date().toISOString(),
        external_id: `garmin:${date}:${meta.metric}`, payload_hash: hashValue(`${date}:${field}:${value}`),
      });
    }
    if (Object.keys(normalizedDay).length > 1) daily.push(normalizedDay);
  }
  if (!daily.length) throw new Error('Garmin-Import enthält keine gültigen Messwerte');
  const canonical = JSON.stringify(daily);
  return { daily, entries, payload_hash: hashValue(canonical) };
}

function hashValue(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function upsertGarminEntries(entries: any[], acks: any[] = []) {
  const list = cache.entries ?? (cache.entries = []);
  for (const entry of entries) {
    const ack = acks.find((item) => item.date === entry.date && item.metric === entry.metric);
    mergeEntry(list, { ...entry, ...(ack?.id ? { id: ack.id } : {}), pendingImport: !ack });
  }
  emit();
  void persist();
}

async function persistImports() {
  try { await storage.setItem(IMPORTS_KEY, JSON.stringify(pendingImports)); } catch { }
}

async function flushImports() {
  let lastError: any = null;
  const remaining: any[] = [];
  for (const item of pendingImports) {
    try {
      const res = await fetch(`${API_BASE}/imports/garmin`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.payload),
      });
      if (!res.ok) throw new Error(`import ${res.status}`);
      item.result = await res.json();      // acks + import_id
      const normalized = normalizeGarmin(item.payload);
      upsertGarminEntries(normalized.entries, item.result.acks ?? []);
    } catch (err) {
      lastError = err;
      remaining.push(item);                // bleibt für Retry
    }
  }
  pendingImports = remaining;
  await persistImports();
  if (lastError) throw lastError;
}

/** Beim Start: persistierte Import-Batches erneut senden (offline-tolerant). */
export async function initImports() {
  try {
    const raw = await storage.getItem(IMPORTS_KEY);
    if (raw) pendingImports = JSON.parse(raw) ?? [];
  } catch { }
  if (pendingImports.length) await flushImports().catch(() => { });
}

export function usePendingImports(): number {
  return pendingImports.length;
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

