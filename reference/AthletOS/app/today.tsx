import React, { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, radius, space } from "../src/theme";
import { useEntries } from "../modules/core/api";
import { addDays, iso, WD } from "../src/lib/date";
import {
  dayValues,
  diffLabel,
  displayValue,
  last7Days,
  formatHours,
  type DayValues,
} from "../src/lib/todayStats";

const ROWS: { key: keyof DayValues; label: string }[] = [
  { key: "sleep", label: "Schlaf" },
  { key: "bedtime", label: "Ins Bett" },
  { key: "wake", label: "Aufgestanden" },
  { key: "mood", label: "Stimmung" },
  { key: "energy", label: "Energie" },
  { key: "water", label: "Wasser" },
  { key: "learning", label: "Lernen" },
];

export default function TodayScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const entries = useEntries();

  const todayIso = iso(new Date());
  const today = useMemo(() => dayValues(entries, todayIso), [entries, todayIso]);
  const yesterday = useMemo(
    () => dayValues(entries, iso(addDays(new Date(), -1))),
    [entries],
  );
  const week = useMemo(() => last7Days(entries), [entries]);

  const hasToday = ROWS.some((r) => today[r.key] !== null);

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[s.content, { paddingTop: insets.top + space.xl }]}
      showsVerticalScrollIndicator={false}
    >
      <View>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={s.back}>‹ Tracken</Text>
        </Pressable>
        <Text style={s.kicker}>
          {hasToday ? `Heute · ${formatHours(today.sleep ?? 0)} Schlaf` : "Heute noch nichts gespeichert"}
        </Text>
        <Text style={s.h1}>Heute</Text>
      </View>

      {!hasToday ? (
        <Pressable style={s.cta} onPress={() => router.push("/(tabs)/checkin")}>
          <Text style={s.ctaTitle}>Check-in starten</Text>
          <Text style={s.ctaSub}>Schlaf, Stimmung und Energie in 30 Sekunden erfassen</Text>
        </Pressable>
      ) : null}

      <View>
        <View style={s.headRow}>
          <Text style={[s.headCell, s.cellValue]}>Wert</Text>
          <Text style={s.headCell}>Heute</Text>
          <Text style={s.headCell}>Gestern</Text>
          <Text style={[s.headCell, s.cellDiff]}>Diff.</Text>
        </View>
        {ROWS.map((row) => (
          <View key={row.key} style={s.row}>
            <Text style={[s.cellValue, s.rowLabel]}>{row.label}</Text>
            <Text style={s.todayValue}>{displayValue(row.key, today)}</Text>
            <Text style={s.yesterdayValue}>{displayValue(row.key, yesterday)}</Text>
            <Text style={s.diff}>{diffLabel(row.key, today, yesterday) ?? ""}</Text>
          </View>
        ))}
      </View>

      <View>
        <Text style={s.h2}>Schlaf, letzte 7 Tage</Text>
        <SleepBars days={week} />
      </View>
    </ScrollView>
  );
}

function SleepBars({ days }: { days: DayValues[] }) {
  const values = days.map((d) => d.sleep);
  const present = values.filter((v): v is number => v !== null);
  const max = Math.max(8, ...present);
  return (
    <View style={s.chartRow} accessibilityRole="image" accessibilityLabel="Schlaf der letzten sieben Tage">
      {days.map((d, i) => {
        const v = d.sleep;
        const pct = v === null ? 0 : Math.max(0.06, Math.min(1, v / max));
        const isToday = i === days.length - 1;
        return (
          <View key={d.date} style={s.chartCol}>
            <View style={s.chartTrack}>
              {v !== null ? (
                <View
           style={[
             s.chartBar,
             { height: `${pct * 100}%` },
             isToday && s.chartBarToday,
                  ]}
                />
              ) : (
                <View style={s.chartGap} />
              )}
            </View>
            <Text style={s.chartLabel}>{WD[new Date(d.date + "T00:00:00").getDay()]}</Text>
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.lg },
  back: { fontSize: 14, fontFamily: fonts.medium, color: colors.accent, marginBottom: space.sm },
  kicker: { fontSize: 13, fontFamily: fonts.medium, color: colors.textDim },
  h1: { fontSize: 28, fontFamily: fonts.bold, color: colors.text, marginTop: 4 },
  h2: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text, marginTop: space.sm, marginBottom: space.sm },
  cta: {
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    padding: space.xl,
    gap: 4,
  },
  ctaTitle: { color: colors.onAccent, fontSize: 20, fontFamily: fonts.bold },
  ctaSub: { color: colors.onAccent, fontSize: 13, fontFamily: fonts.regular },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: space.sm,
  },
  headCell: { width: 70, fontSize: 12, fontFamily: fonts.regular, color: colors.textDim },
  cellValue: { flex: 1, minWidth: 0 },
  cellDiff: { textAlign: "right" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowLabel: { fontSize: 14, fontFamily: fonts.regular, color: colors.text },
  todayValue: { width: 70, fontFamily: fonts.numSemi, fontSize: 24, lineHeight: 28, color: colors.text },
  yesterdayValue: { width: 70, fontSize: 14, fontFamily: fonts.regular, color: colors.textDim },
  diff: { width: 70, fontSize: 13, fontFamily: fonts.semibold, color: colors.text, textAlign: "right" },
  chartRow: { flexDirection: "row", alignItems: "flex-end", height: 150, gap: space.sm },
  chartCol: { flex: 1, alignItems: "center", height: "100%" },
  chartTrack: { flex: 1, width: "100%", justifyContent: "flex-end", alignItems: "stretch", paddingHorizontal: 4 },
  chartBar: { backgroundColor: colors.accentMuted, borderRadius: 6 },
  chartBarToday: { backgroundColor: colors.accent },
  chartGap: {
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.borderStrong,
  },
  chartLabel: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDim, marginTop: space.xs },
});
