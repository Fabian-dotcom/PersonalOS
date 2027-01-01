/**
 * modules/core/registry.ts – Registry-Zugriff für die App.
 *
 * Lädt die Data Registry einmalig vom Backend (`GET /registry`), cached sie
 * offline in AsyncStorage (Registry ist im Repo versioniert – die App kann
 * auch offline strikt nur registrierte Metriken anbieten).
 *
 * - useRegistry(): Metriken + Kategorien (reaktiv)
 * - validateMetric(): Registry-Pflicht VOR dem Speichern (2. Verteidigungslinie
 *   neben dem Backend, G6: ungültige Einträge entstehen gar nicht erst)
 * - registryFieldsForCheckin(): core-Metriken für den Daily Check-in (G10)
 */
import { useEffect, useState } from 'react';
import { storage } from './storage';
import { API_BASE } from './api';
import bundledRegistry from '../../src/data/registry.json';

const REGISTRY_KEY = 'personalos.registry.v1';

export interface RegistryMetric {
  id: string;
  category: string;
  name: string;
  type: 'boolean' | 'integer' | 'number' | 'string';
  unit: string;
  frequency: 'daily' | 'event' | 'automatic' | 'weekly' | 'monthly' | 'quarterly';
  priority: 'core' | 'extended' | 'later';
  sources: string[];
  enabled: boolean;
  csv_category?: string;
  csv_capture?: string;
  csv_prio?: string;
  input_component?: string;
  options?: string[];
  subfields?: string[];
  allow_custom?: boolean;
  comparable?: boolean;
  required?: boolean;
  help?: string;
}
export interface Registry {
  version: string;
  metrics: RegistryMetric[];
  categories: Record<string, string>;
  units: string[];
  aliases?: Record<string, string>;
}

let registry: Registry | null = bundledRegistry as Registry;
let registryListeners = new Set<() => void>();

async function loadCached(): Promise<Registry | null> {
  try {
    const raw = await storage.getItem(REGISTRY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

/** Beim App-Start: gecachte Registry laden, dann vom Server aktualisieren. */
export async function initRegistry() {
  registry = (await loadCached()) ?? (bundledRegistry as Registry);
  registryListeners.forEach(l => l());
  try {
    const res = await fetch(`${API_BASE}/registry`);
    const data: Registry = await res.json();
    registry = data;
    await storage.setItem(REGISTRY_KEY, JSON.stringify(data));
    registryListeners.forEach(l => l());
  } catch { /* offline: gecachte Registry bleibt */ }
}

export function useRegistry(): { registry: Registry | null; ready: boolean } {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force(x => x + 1);
    registryListeners.add(l);
    return () => { registryListeners.delete(l); };
  }, []);
  return { registry, ready: registry != null };
}

/** Registry-Pflicht (2. Verteidigungslinie): Metrik + Kategorie + Quelle + Unit prüfen. */
export function validateMetric(
  category: string, metric: string, source = 'manual',
  value?: any, unit?: string,
): { ok: true; metric: RegistryMetric } | { ok: false; error: string } {
  if (!registry) return { ok: false, error: 'Registry noch nicht geladen' };
  const resolvedId = resolveMetricId(metric);
  const m = registry.metrics.find(x => x.id === resolvedId);
  if (!m) return { ok: false, error: `Metrik ${metric} ist nicht registriert` };
  if (m.category !== category) return { ok: false, error: `${metric} gehört zu ${m.category}, nicht ${category}` };
  if (!m.sources.includes(source)) return { ok: false, error: `Quelle ${source} für ${metric} nicht erlaubt` };
  if (unit && unit !== m.unit) return { ok: false, error: `Einheit ${unit} für ${metric} falsch (erwartet: ${m.unit})` };
  if (value === null || value === undefined || value === '') {
    return { ok: false, error: `${metric}: fehlende Werte werden nicht gespeichert` };
  }
  return { ok: true, metric: m };
}

/** Resolve a legacy CSV slug to its stable canonical registry id. */
export function resolveMetricId(id: string): string {
  return registry?.aliases?.[id] ?? id;
}

/**
 * Daily Check-in-Felder (G10, 2–5 Minuten): alle Metriken mit
 * frequency=daily UND priority=core, gruppiert nach Kategorie,
 * nur manuell erfassbare. Automatische Metriken (Garmin etc.)
 * erscheinen bewusst NICHT – sie werden importiert.
 */
export function registryCheckinSections(): {
  title: string; category: string; fields: { metric: string; label: string; kind: 'scale' | 'bool' | 'number' | 'text' | 'time'; unit: string; input_component?: string }[];
}[] {
  if (!registry) return [];
  const KIND_BY_UNIT: Record<string, 'scale' | 'bool' | 'number' | 'text' | 'time'> = {
    scale_1_5: 'scale', bool: 'bool', time: 'time',
    min: 'number', h: 'number', km: 'number', ml: 'number', eur: 'number',
    count: 'number', percent: 'number', ms: 'number', kg: 'number', note: 'number',
  };
  const byCat = new Map<string, RegistryMetric[]>();
  for (const m of registry.metrics) {
    if (m.frequency !== 'daily' || m.priority !== 'core' || !m.enabled) continue;
    if (!m.sources.includes('manual')) continue;
    const list = byCat.get(m.category) ?? [];
    list.push(m);
    byCat.set(m.category, list);
  }
  const sections: ReturnType<typeof registryCheckinSections> = [];
  for (const [category, metrics] of byCat) {
    sections.push({
      title: registry!.categories[category] ?? category,
      category,
      fields: metrics.map(m => ({
        metric: m.id,
        label: m.name,
        kind: KIND_BY_UNIT[m.unit] ?? 'text',
        unit: m.unit,
        input_component: m.input_component,
      })),
    });
  }
  return sections;
}

/** Auto-Metriken, die aus Imports kommen (für „Automatisch erfasst“-Anzeige). */
export function registryAutomaticMetrics(): RegistryMetric[] {
  if (!registry) return [];
  return registry.metrics.filter(m => m.frequency === 'automatic' && m.enabled);
}

