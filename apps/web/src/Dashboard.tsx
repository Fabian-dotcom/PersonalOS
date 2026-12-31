import React, { useEffect, useMemo, useState } from "react";
import {
  LineChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@lifeos/shared";

const METRICS: [string, string, string][] = [
  ["mood", "Stimmung", "scale_1_5"],
  ["sleep_quality_subj", "Schlafqualität", "scale_1_5"],
  ["productivity_subj", "Produktivität", "scale_1_5"],
  ["study_minutes", "Lernzeit (min)", "min"],
  ["programming_minutes", "Programmierzeit (min)", "min"],
  ["workout_minutes", "Training (min)", "min"],
  ["gaming_minutes", "Gaming (min)", "min"],
  ["water_ml", "Wasser (ml)", "ml"],
];

const HEATMAP_METRIC = METRICS.map(([m, label]) => [m, label] as const);

function yearBounds() {
  const y = new Date().getFullYear();
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

export default function Dashboard() {
  const [metric, setMetric] = useState("mood");
  const [data, setData] = useState<{ date: string; value: number | null }[]>(
    [],
  );

  useEffect(() => {
    const { from, to } = yearBounds();
    api.stats(metric, from, to).then(setData);
  }, [metric]);

  const byDate = useMemo(
    () => Object.fromEntries(data.map((d) => [d.date, d.value])),
    [data],
  );
  const days = useMemo(() => {
    const { from, to } = yearBounds();
    const out: string[] = [];
    const d = new Date(from);
    while (d <= new Date(to)) {
      out.push(d.toISOString().slice(0, 10));
      d.setDate(d.getDate() + 1);
    }
    return out;
  }, []);

  const nums = data.map((d) => d.value).filter((v): v is number => v != null);
  const avg = nums.length
    ? nums.reduce((a, b) => a + b, 0) / nums.length
    : null;
  const max = Math.max(1, ...nums);

  return (
    <div>
      <div className="kpis" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="dim">Erfasste Tage</div>
          <div className="kpi">{nums.length}</div>
        </div>
        <div className="card">
          <div className="dim">Durchschnitt</div>
          <div className="kpi">{avg != null ? avg.toFixed(1) : "–"}</div>
        </div>
        <div className="card">
          <div className="dim">Jahr</div>
          <div className="kpi">{new Date().getFullYear()}</div>
        </div>
      </div>
      <div className="card">
        <h2>Jahres-Heatmap</h2>
        <div className="row" style={{ marginBottom: 12 }}>
          <select value={metric} onChange={(e) => setMetric(e.target.value)}>
            {HEATMAP_METRIC.map(([m, l]) => (
              <option key={m} value={m}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="grid">
          {days.map((d) => {
            const v = byDate[d];
            const alpha = v == null ? 0 : 0.15 + 0.85 * (v / max);
            return (
              <div
                key={d}
                className="cell"
                title={`${d}: ${v ?? "kein Wert"}`}
                style={{
                  background:
                    v == null ? undefined : `rgba(124,108,240,${alpha})`,
                }}
              />
            );
          })}
        </div>
      </div>
      <div className="card">
        <h2>Verlauf</h2>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart
            data={data.map((d) => ({ ...d, value: d.value ?? undefined }))}
          >
            <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#8b90a0" }} />
            <YAxis tick={{ fontSize: 10, fill: "#8b90a0" }} />
            <Tooltip />
            <Line
              type="monotone"
              dataKey="value"
              stroke="#7c6cf0"
              dot={false}
              strokeWidth={2}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
