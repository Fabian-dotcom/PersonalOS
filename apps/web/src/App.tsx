/**
 * Dashboard – Registry-gesteuerte Auswertungsoberfläche.
 *
 * Bereiche: Übersicht · Kalender (Jahresheatmap) · Kategorien · Metriken ·
 * Vergleiche · Zusammenhänge · Datenqualität.
 *
 * Anforderungen (Dashboard-Meilenstein):
 * - Registry-gesteuert: Metrik-Auswahl kommt aus GET /registry – neue Metriken
 *   erscheinen automatisch (kein hartcodieren)
 * - Keine erfundenen Daten: fehlende Tage bleiben Lücken (Backend liefert sie
 *   gar nicht; das UI füllt keine nulls)
 * - Quellentrennung: Filter nach Quelle (all/garmin/manual/…)
 * - Zeitraumfilter: Tag/Woche/Monat/Quartal/Jahr + frei
 * - Korrelationen: nur als Beobachtung, Hinweis auf keine Kausalität
 * - Responsive: CSS-Grid, funktioniert Desktop/Tablet/Smartphone
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, Legend,
} from 'recharts';
import { API_BASE } from '@lifeos/shared';

// ---------- Registry-Client ----------

interface Metric {
  id: string; category: string; name: string; type: string;
  unit: string; frequency: string; priority: string; sources: string[];
}
interface Registry { version: string; metrics: Metric[]; categories: Record<string, string>; }

function useRegistry(): Registry | null {
  const [reg, setReg] = useState<Registry | null>(null);
  useEffect(() => { fetch(`${API_BASE}/registry`).then(r => r.json()).then(setReg).catch(() => { }); }, []);
  return reg;
}

// ---------- Zeitraum-Filter ----------

type Range = { from: string; to: string; label: string };
const YEAR = 2027;

function ranges(): Range[] {
  const y = YEAR;
  return [
    { label: 'Ganzes Jahr', from: `${y}-01-01`, to: `${y}-12-31` },
    ...['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map((m, i) => ({
      label: `Monat ${i + 1}`,
      from: `${y}-${m}-01`,
      to: `${y}-${m}-${new Date(y, i + 1, 0).getDate()}`,
    })),
    { label: 'Q1', from: `${y}-01-01`, to: `${y}-03-31` },
    { label: 'Q2', from: `${y}-04-01`, to: `${y}-06-30` },
    { label: 'Q3', from: `${y}-07-01`, to: `${y}-09-30` },
    { label: 'Q4', from: `${y}-10-01`, to: `${y}-12-31` },
  ];
}

// ---------- Heatmap-Farbskala (metrik-spezifisch, kein "hoch = gut") ----------

/** Richtungsinfo je Metrik: 1 = mehr ist besser, -1 = weniger ist besser, 0 = neutral. */
const DIRECTION: Record<string, 1 | -1 | 0> = {
  scale_1_5: 1, min: 0, h: 0, km: 0, ml: 0, count: 0, eur: 0, percent: 1,
  bpm: 0, ms: 0, kg: 0, bool: 1, text: 0, time: 0, note: 0,
};
const METRIC_DIRECTION: Record<string, 1 | -1 | 0> = {
  mood: 1, energy: 1, sleep_quality_subjective: 1, wellbeing: 1, productivity_subjective: 1,
  stress: -1, restic_hr: -1, resting_hr: -1, workout_minutes: 1, study_minutes: 1,
  gaming_minutes: 0, social_media_minutes: -1, phone_minutes: -1,
};

function heatmapColor(value: number | null, max: number, metric: string): string {
  if (value == null) return '#222633';                 // Lücke: neutral dunkel, KEIN rot
  const dir = METRIC_DIRECTION[metric] ?? 0;
  const intensity = max ? 0.15 + 0.85 * (value / max) : 0.5;
  if (dir === -1) return `rgba(240,163,92,${intensity})`;   // weniger = besser → orange-Skala
  if (dir === 1) return `rgba(62,207,142,${intensity})`;    // mehr = besser → grün-Skala
  return `rgba(124,108,240,${intensity})`;                  // neutral → violett
}

// ---------- Hauptkomponente ----------

type Tab = 'overview' | 'calendar' | 'categories' | 'metrics' | 'compare' | 'correlation' | 'quality';

export default function App() {
  const registry = useRegistry();
  const [tab, setTab] = useState<Tab>('overview');
  const [rangeIdx, setRangeIdx] = useState(0);
  const [source, setSource] = useState('all');
  const range = ranges()[rangeIdx];

  const metricsByCat = useMemo(() => {
    const byCat: Record<string, Metric[]> = {};
    (registry?.metrics ?? []).forEach(m => {
      if (m.priority === 'later') return;
      (byCat[m.category] ??= []).push(m);
    });
    return byCat;
  }, [registry]);

  if (!registry) return <div className="dim">Registry wird geladen…</div>;

  const tabs: [Tab, string][] = [
    ['overview', 'Übersicht'], ['calendar', 'Kalender'], ['categories', 'Kategorien'],
    ['metrics', 'Metriken'], ['compare', 'Vergleiche'], ['correlation', 'Zusammenhänge'],
    ['quality', 'Datenqualität'],
  ];

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: 16 }}>
      <h1>PersonalOS – Dashboard {YEAR}</h1>
      <nav>
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>
      <div className="filters">
        <select value={rangeIdx} onChange={e => setRangeIdx(+e.target.value)}>
          {ranges().map((r, i) => <option key={r.label} value={i}>{r.label} ({r.from} – {r.to})</option>)}
        </select>
        <select value={source} onChange={e => setSource(e.target.value)}>
          {['all', 'manual', 'garmin', 'voice', 'athleticos', 'phone', 'pc_timer', 'calendar'].map(s =>
            <option key={s} value={s}>{s === 'all' ? 'Alle Quellen' : s}</option>)}
        </select>
      </div>
      {tab === 'overview' && <Overview registry={registry} range={range} source={source} />}
      {tab === 'calendar' && <CalendarView registry={registry} />}
      {tab === 'categories' && <Categories registry={registry} metricsByCat={metricsByCat} range={range} source={source} />}
      {tab === 'metrics' && <MetricsView registry={registry} range={range} source={source} />}
      {tab === 'compare' && <CompareView registry={registry} source={source} />}
      {tab === 'correlation' && <CorrelationView registry={registry} range={range} source={source} />}
      {tab === 'quality' && <QualityView year={YEAR} />}
    </div>
  );
}

// ---------- Übersicht ----------

function Overview({ registry, range, source }: { registry: Registry; range: Range; source: string }) {
  const coreMetrics = registry.metrics.filter(m => m.priority === 'core' && m.frequency === 'daily');
  const [summaries, setSummaries] = useState<Record<string, any>>({});

  useEffect(() => {
    Promise.all(coreMetrics.map(m =>
      fetch(`${API_BASE}/analytics/summary/${m.id}?from=${range.from}&to=${range.to}${source !== 'all' ? `&source=${source}` : ''}`)
        .then(r => r.json()).then(s => [m.id, s])))
      .then(entries => setSummaries(Object.fromEntries(entries)));
  }, [range, source, registry]);

  return (
    <div>
      <div className="kpis">
        {coreMetrics.slice(0, 12).map(m => {
          const s = summaries[m.id];
          return (
            <div className="card" key={m.id}>
              <div className="dim">{m.name}</div>
              <div className="kpi">{s?.avg != null ? s.avg : '–'}</div>
              <div className="dim">
                {s ? `${s.days} Tage` : ''} {s?.trend != null && s.trend !== 0 ? (s.trend > 0 ? '↗' : '↘') : ''}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Jahreskalender (Heatmap) ----------

function CalendarView({ registry }: { registry: Registry }) {
  const [metric, setMetric] = useState('');   // leer = Datenverfügbarkeit
  const [data, setData] = useState<any>(null);
  const selectable = useMemo(() => registry.metrics.filter(m => m.frequency !== 'automatic'), [registry]);

  useEffect(() => {
    const q = metric ? `?metric=${metric}` : '';
    fetch(`${API_BASE}/analytics/heatmap/2027${q}`).then(r => r.json()).then(setData);
  }, [metric]);

  const days = data?.days ?? [];
  const byDate = Object.fromEntries(
    metric ? days.map((d: any) => [d.date, d.value])
           : days.map((d: any) => [d.date, d.metrics]));
  const maxVal = Math.max(1, ...Object.values(byDate).map((v: any) => +v || 0));

  const yearDays: string[] = useMemo(() => {
    const out: string[] = [];
    const d = new Date(2027, 0, 1);
    while (d.getFullYear() === 2027) { out.push(d.toISOString().slice(0, 10)); d.setDate(d.getDate() + 1); }
    return out;
  }, []);

  // Monatszeilen (wie GitHub-Beitrags-Grid)
  const weeks: string[][] = useMemo(() => {
    const cols: string[][] = [];
    let col: string[] = Array(new Date(2027, 0, 1).getDay()).fill('');
    yearDays.forEach(d => {
      col.push(d);
      if (new Date(d).getDay() === 6) { cols.push(col); col = []; }
    });
    if (col.length) cols.push(col);
    return cols;
  }, [yearDays]);

  return (
    <div>
      <div className="card">
        <h2>Jahreskalender 2027</h2>
        <div className="filters">
          <select value={metric} onChange={e => setMetric(e.target.value)}>
            <option value="">Datenverfügbarkeit (Metriken pro Tag)</option>
            {selectable.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 3, overflowX: 'auto', padding: '8px 0' }}>
          <div>
            {weeks.map((week, wi) => (
              <div key={wi} style={{ display: 'flex', gap: 3, marginBottom: 3 }}>
                {week.map((d, di) => {
                  const v = d ? (byDate[d] as any) ?? null : undefined;
                  return (
                    <div key={di} title={d ? `${d}: ${v ?? 'keine Daten'}` : ''}
                      style={{
                        width: 13, height: 13, borderRadius: 3,
                        background: d ? heatmapColor(v == null ? null : +v, maxVal, metric) : 'transparent',
                      }} />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="dim">
          {metric
            ? 'Farbskala ist metrik-spezifisch: grün = mehr ist besser, orange = weniger ist besser, violett = neutral. Grau = keine Daten (Lücke, kein "schlecht").'
            : 'Zeigt, an welchen Tagen wie viele verschiedene Metriken erfasst wurden.'}
        </div>
      </div>
    </div>
  );
}

// ---------- Kategorien ----------

function Categories({ registry, metricsByCat, range, source }: any) {
  return (
    <div>
      {Object.entries(metricsByCat).map(([cat, metrics]: [string, any]) => (
        <div className="card" key={cat}>
          <h2>{registry.categories[cat] ?? cat}</h2>
          <MetricCharts metrics={metrics} range={range} source={source} />
        </div>
      ))}
    </div>
  );
}

// ---------- Metriken ----------

function MetricsView({ registry, range, source }: any) {
  const [selected, setSelected] = useState<string>(registry.metrics[0]?.id ?? '');
  const metric = registry.metrics.find((m: Metric) => m.id === selected);
  return (
    <div>
      <div className="card">
        <div className="filters">
          <select value={selected} onChange={e => setSelected(e.target.value)}>
            {registry.metrics.map((m: Metric) => (
              <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>
            ))}
          </select>
        </div>
        {metric && <TimeSeriesChart metric={metric} range={range} source={source} showStats />}
      </div>
    </div>
  );
}

function MetricCharts({ metrics, range, source, showStats }: any) {
  return (
    <div>
      {metrics.map((m: Metric) => (
        <TimeSeriesChart key={m.id} metric={m} range={range} source={source} showStats={showStats} />
      ))}
    </div>
  );
}

function TimeSeriesChart({ metric, range, source, showStats }: any) {
  const [data, setData] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);

  useEffect(() => {
    const q = `${metric.id}&from=${range.from}&to=${range.to}${source !== 'all' ? `&source=${source}` : ''}`;
    fetch(`${API_BASE}/analytics/timeseries/${q}`).then(r => r.json()).then(setData);
    fetch(`${API_BASE}/analytics/summary/${q}`).then(r => r.json()).then(setSummary);
  }, [metric, range, source]);

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <b style={{ fontSize: 14 }}>{metric.name}</b>
        {showStats && summary?.days > 0 && (
          <span className="dim">Ø {summary.avg} · min {summary.min} · max {summary.max} · {summary.days} Tage
            {summary.trend != null && summary.trend !== 0 ? (summary.trend > 0 ? ' ↗' : ' ↘') : ''}</span>
        )}
      </div>
      {data.length === 0 ? (
        <div className="dim">Noch keine Daten in diesem Zeitraum (Lücke, kein Fehler).</div>
      ) : (
        <ResponsiveContainer width="100%" height={160}>
          <LineChart data={data}>
            <CartesianGrid stroke="#222633" />
            <XAxis dataKey="date" tick={{ fontSize: 9, fill: '#8b90a0' }} />
            <YAxis tick={{ fontSize: 9, fill: '#8b90a0' }} />
            <Tooltip />
            <Line type="monotone" dataKey="value" stroke="#7c6cf0" strokeWidth={2} dot={data.length < 40} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

// ---------- Vergleiche ----------

function CompareView({ registry, source }: any) {
  const [metric, setMetric] = useState('mood');
  const [granularity, setGranularity] = useState('month');
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    fetch(`${API_BASE}/analytics/compare?metric=${metric}&granularity=${granularity}&year=2027${source !== 'all' ? `&source=${source}` : ''}`)
      .then(r => r.json()).then(setData);
  }, [metric, granularity, source]);

  return (
    <div className="card">
      <h2>Vergleiche</h2>
      <div className="filters">
        <select value={metric} onChange={e => setMetric(e.target.value)}>
          {registry.metrics.filter((m: Metric) => m.frequency !== 'automatic').map((m: Metric) =>
            <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <select value={granularity} onChange={e => setGranularity(e.target.value)}>
          {['week', 'month', 'quarter', 'year'].map(g =>
            <option key={g} value={g}>{g === 'week' ? 'Woche' : g === 'month' ? 'Monat' : g === 'quarter' ? 'Quartal' : 'Jahr'}</option>)}
        </select>
      </div>
      {data?.periods?.length ? (
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={data.periods}>
            <CartesianGrid stroke="#222633" />
            <XAxis dataKey="period" tick={{ fontSize: 10, fill: '#8b90a0' }} />
            <YAxis tick={{ fontSize: 10, fill: '#8b90a0' }} />
            <Tooltip />
            <Bar dataKey="avg" fill="#7c6cf0" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      ) : <div className="dim">Noch keine Daten für diesen Vergleich.</div>}
    </div>
  );
}

// ---------- Zusammenhänge ----------

function CorrelationView({ registry, range, source }: any) {
  const [a, setA] = useState('mood');
  const [b, setB] = useState('sleep_quality_subjective');
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    fetch(`${API_BASE}/analytics/correlation?metric_a=${a}&metric_b=${b}&from=${range.from}&to=${range.to}${source !== 'all' ? `&source=${source}` : ''}`)
      .then(r => r.json()).then(setResult);
  }, [a, b, range, source]);

  return (
    <div className="card">
      <h2>Zusammenhänge</h2>
      <div className="filters">
        <select value={a} onChange={e => setA(e.target.value)}>
          {registry.metrics.map((m: Metric) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <span style={{ alignSelf: 'center' }}> ↔ </span>
        <select value={b} onChange={e => setB(e.target.value)}>
          {registry.metrics.map((m: Metric) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>
      {result && (
        <div>
          <div className="kpi">
            {result.correlation != null ? result.correlation : '–'}
            <span className="dim" style={{ fontSize: 13, marginLeft: 8 }}>{result.interpretation}</span>
          </div>
          <div className="dim">{result.note}</div>
          <div className="dim">{result.n} gemeinsame Tage</div>
        </div>
      )}
    </div>
  );
}

// ---------- Datenqualität ----------

function QualityView({ year }: { year: number }) {
  const [q, setQ] = useState<any>(null);
  useEffect(() => { fetch(`${API_BASE}/analytics/quality?year=${year}`).then(r => r.json()).then(setQ); }, [year]);
  if (!q) return <div className="dim">Lade…</div>;
  return (
    <div>
      <div className="kpis">
        <div className="card"><div className="dim">Tage erfasst</div><div className="kpi">{q.days_recorded}</div></div>
        <div className="card"><div className="dim">Vollständigkeit</div><div className="kpi">{q.completeness != null ? `${q.completeness}%` : '–'}</div><div className="dim">{q.completeness_note}</div></div>
        <div className="card"><div className="dim">Korrekturen</div><div className="kpi">{q.corrections}</div></div>
        <div className="card"><div className="dim">Imports</div><div className="kpi">{q.imports.total}</div><div className="dim">{q.imports.failed} fehlgeschlagen</div></div>
      </div>
      <div className="card">
        <h2>Quellenverteilung</h2>
        {q.by_source.length === 0 ? <div className="dim">Noch keine Daten.</div> : (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={q.by_source}>
              <XAxis dataKey="source" tick={{ fontSize: 11, fill: '#8b90a0' }} />
              <YAxis tick={{ fontSize: 10, fill: '#8b90a0' }} />
              <Tooltip />
              <Bar dataKey="entries" fill="#3ecf8e" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
