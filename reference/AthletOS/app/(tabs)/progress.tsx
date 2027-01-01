import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";
import { colors, fonts, radius, space } from "../../src/theme";
import { useDB, useRegistry } from "@personalos/core";
import { useEntries } from "../../modules/core/api";
import { addDays, iso, fmtDuration, startOfWeek } from "../../src/lib/date";
import { daySummary, formatSleep } from "../../src/lib/todayValues";

type Range = 3 | 6 | 12;

export default function ProgressScreen() {
  const db = useDB();
  const entries = useEntries();
  const { registry } = useRegistry();
  const insets = useSafeAreaInsets();
  const [rangeMonths, setRangeMonths] = useState<Range>(6);

  const since = useMemo(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - rangeMonths);
    return iso(d);
  }, [rangeMonths]);

  // 5-km-Verlauf
  const runs5k = useMemo(
    () =>
      db.trainings
        .filter((t) => t.kind === "run" && t.metrics?.["5km"] && t.date >= since)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((t) => ({ date: t.date, sec: t.metrics!["5km"] })),
    [db.trainings, since],
  );
  const pb5k = runs5k.length ? Math.min(...runs5k.map((r) => r.sec)) : null;
  const first5k = runs5k.length ? runs5k[0].sec : null;
  const delta5k = pb5k !== null && first5k !== null ? first5k - pb5k : null;

  // Trainings pro Woche (letzte 8 Wochen)
  const weekly = useMemo(() => {
    const out: { label: string; count: number; current: boolean }[] = [];
    const thisWeek = startOfWeek(new Date());
    for (let i = 7; i >= 0; i--) {
      const ws = addDays(thisWeek, -i * 7);
      const we = addDays(ws, 7);
      const count = db.trainings.filter((t) => t.date >= iso(ws) && t.date < iso(we)).length;
      out.push({ label: `${ws.getDate()}.`, count, current: i === 0 });
    }
    return out;
  }, [db.trainings]);

  // Schlaf-Schnitt (letzte 7 Tage mit Wert)
  const sleepAvg = useMemo(() => {
    const vals: number[] = [];
    for (let i = 0; i < 7; i++) {
      const date = iso(addDays(new Date(), -i));
      const s = daySummary(entries, date).sleep;
      if (s !== null && s > 0) vals.push(s);
    }
    if (!vals.length) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }, [entries]);

  // Alle gespeicherten Registry-Messwerte im Zeitraum (nicht nur Training/Schlaf)
  const metricSummary = useMemo(() => {
    const inRange = entries.filter((e) => typeof e.date === "string" && e.date >= since);
    const byMetric = new Map<string, { metric: string; count: number; last: any }>();
    for (const e of inRange) {
      if (!e?.metric) continue;
      const cur = byMetric.get(e.metric);
      if (cur) {
        cur.count++;
        if (String(e.date) >= String(cur.last?.date ?? "")) cur.last = e;
      } else {
        byMetric.set(e.metric, { metric: e.metric, count: 1, last: e });
      }
    }
    return [...byMetric.values()].sort((a, b) => b.count - a.count);
  }, [entries, since]);

  const bestRow = useMemo(() => {
    const lifts = db.trainings.filter((t) => t.kind === "strength" && t.sets?.length);
    let best: { name: string; weight: number; reps: number; est: number } | null = null;
    for (const t of lifts) {
      for (const set of t.sets ?? []) {
        const est = set.weight * (1 + set.reps / 30);
        if (!best || est > best.est) best = { name: set.exercise, weight: set.weight, reps: set.reps, est };
      }
    }
    return best;
  }, [db.trainings]);

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[s.content, { paddingTop: insets.top + space.xl }]}
      showsVerticalScrollIndicator={false}
    >
      <View>
        <Text style={s.kicker}>Letzte {rangeMonths} Monate</Text>
        <Text style={s.h1}>Fortschritt</Text>
      </View>

      <View style={s.seg}>
        {([3, 6, 12] as const).map((m) => (
          <Pressable
            key={m}
            onPress={() => setRangeMonths(m)}
            style={[s.segBtn, rangeMonths === m && s.segBtnOn]}
          >
            <Text style={[s.segText, rangeMonths === m && s.segTextOn]}>{m} Monate</Text>
          </Pressable>
        ))}
      </View>

      <View>
        <Text style={s.label}>
          {bestRow ? `${bestRow.name}, geschätztes 1RM` : "5 km, Bestzeit"}
        </Text>
        <View style={s.bigRow}>
          <Text style={s.bigNumber}>
            {bestRow ? bestRow.est.toFixed(1).replace(".", ",") : pb5k ? fmtDuration(pb5k) : "—"}
          </Text>
          {bestRow ? <Text style={s.unit}>kg</Text> : null}
          {delta5k !== null && delta5k > 0 ? (
            <Text style={s.delta}>−{Math.round(delta5k)} s</Text>
          ) : null}
        </View>
        <FiveKChart runs={runs5k} />
      </View>

      <View>
        <Text style={s.h2}>Trainings pro Woche</Text>
        <WeeklyBars data={weekly} />
      </View>

      <View style={s.statGrid}>
        <StatCell label="5 km" value={pb5k ? fmtDuration(pb5k) : "—"} sub="Bestzeit" />
        <StatCell
          label="Schlaf"
          value={sleepAvg !== null ? formatSleep(sleepAvg) : "—"}
          sub="Schnitt 7 Tage"
        />
        <StatCell
          label="Einheiten"
          value={`${db.trainings.filter((t) => t.date >= since).length}`}
          sub={`in ${rangeMonths} Monaten`}
        />
      </View>

      {/* Alle gespeicherten Messwerte im Zeitraum (Registry) */}
      <View>
        <Text style={s.h2}>Gespeicherte Messwerte</Text>
        {metricSummary.length === 0 ? (
          <Text style={s.chartEmpty}>
            Noch keine Messwerte im Zeitraum – erfasst werden sie im Check-in und unter „Mehr → Alle Messwerte“.
          </Text>
        ) : (
          metricSummary.slice(0, 12).map((row) => (
            <View key={row.metric} style={s.metricRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.metricName}>
                  {registry?.metrics.find((m) => m.id === row.metric)?.name ?? row.metric}
                </Text>
                <Text style={s.metricSub}>
                  {row.count} {row.count === 1 ? "Eintrag" : "Einträge"} · zuletzt {String(row.last?.date ?? "")}
                </Text>
              </View>
              <Text style={s.metricValue}>
                {String(row.last?.value ?? "")} {row.last?.unit && row.last.unit !== "text" ? row.last.unit : ""}
              </Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

function StatCell({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <View style={s.statCell}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statSub}>{sub}</Text>
    </View>
  );
}

function formatAvg(h: number) {
  const total = Math.round(h * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function FiveKChart({ runs }: { runs: { date: string; sec: number }[] }) {
  const W = 350;
  const H = 140;
  const pad = 12;
  if (runs.length < 2) {
    return <Text style={s.chartEmpty}>Mindestens zwei Werte im Zeitraum nötig.</Text>;
  }
  const ys = runs.map((r) => r.sec);
  const min = Math.min(...ys);
  const max = Math.max(...ys);
  const span = max - min || 1;
  const px = (i: number) => pad + (i / (runs.length - 1)) * (W - pad * 2);
  const py = (v: number) => pad + ((v - min) / span) * (H - pad * 2);
  const points = runs.map((r, i) => `${px(i)},${py(r.sec)}`).join(" ");
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ marginTop: space.md }}>
      {[0, 0.5, 1].map((f) => (
        <Line
          key={f}
          x1={0}
          x2={W}
          y1={pad + (H - pad * 2) * f}
          y2={pad + (H - pad * 2) * f}
          stroke={colors.border}
          strokeWidth={1}
        />
      ))}
      <Polyline points={points} fill="none" stroke={colors.accent} strokeWidth={3} strokeLinejoin="round" />
      <Circle cx={px(runs.length - 1)} cy={py(runs[runs.length - 1].sec)} r={5} fill={colors.accent} />
    </Svg>
  );
}

function WeeklyBars({ data }: { data: { label: string; count: number; current: boolean }[] }) {
  const W = 350;
  const H = 100;
  const max = Math.max(1, ...data.map((d) => d.count));
  const bw = W / data.length;
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ marginTop: space.sm }}>
      {data.map((d, i) => {
        const h = (d.count / max) * (H - 18);
        return (
          <React.Fragment key={i}>
            <Rect
              x={i * bw + 4}
              y={H - 18 - h}
              width={bw - 8}
              height={Math.max(2, h)}
              rx={4}
              fill={d.current ? colors.accent : colors.accentMuted}
            />
            <SvgText
              x={i * bw + bw / 2}
              y={H - 4}
              fill={colors.textDim}
       fontSize={10}
              textAnchor="middle"
            >
              {d.label}
            </SvgText>
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.xxl },
  kicker: { fontSize: 13, fontFamily: fonts.medium, color: colors.textDim },
  h1: { fontSize: 28, fontFamily: fonts.bold, color: colors.text, marginTop: 4 },
  h2: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text, marginBottom: space.sm },
  seg: {
    flexDirection: "row",
    backgroundColor: colors.card,
    borderRadius: radius.full,
    padding: 2,
  },
  segBtn: { flex: 1, paddingVertical: space.sm, borderRadius: radius.full, alignItems: "center" },
  segBtnOn: { backgroundColor: colors.ink },
  segText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textDim },
  segTextOn: { color: colors.onAccent },
  label: { fontSize: 13, fontFamily: fonts.regular, color: colors.textDim },
  bigRow: { flexDirection: "row", alignItems: "baseline", gap: space.sm },
  bigNumber: { fontFamily: fonts.num, fontSize: 64, lineHeight: 68, color: colors.text },
  unit: { fontSize: 14, fontFamily: fonts.regular, color: colors.textDim },
  delta: { fontSize: 14, fontFamily: fonts.semibold, color: colors.accent },
  chartEmpty: { fontSize: 13, fontFamily: fonts.regular, color: colors.textDim, marginTop: space.sm },
  statGrid: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.lg,
  },
  statCell: { flex: 1 },
  statLabel: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDim },
  statValue: { fontFamily: fonts.num, fontSize: 32, lineHeight: 36, color: colors.text },
  statSub: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDim },
  metricRow: { flexDirection: "row", alignItems: "center", paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: colors.border },
  metricName: { fontSize: 14, fontFamily: fonts.medium, color: colors.text },
  metricSub: { fontSize: 11, fontFamily: fonts.regular, color: colors.textDim },
  metricValue: { fontSize: 14, fontFamily: fonts.semibold, color: colors.text },
});
