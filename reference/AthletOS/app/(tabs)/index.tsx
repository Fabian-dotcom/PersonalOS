import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { colors, fonts, radius, space } from "../../src/theme";
import { BigNumber } from "../../src/components/ui";
import { addTraining, useDB, useRegistry } from "@personalos/core";
import { useEntries, pushEntry } from "../../modules/core/api";
import { iso, WDL, MONTHS, addDays, startOfWeek } from "../../src/lib/date";
import { MetricInput } from "../../src/components/MetricInput";
import { hasMetricValue, parseMetricValue } from "../../src/lib/metricValues";

type Quick = "training" | "water" | "learning" | "money" | null;

function dayTotals(entries: any[], date: string) {
  const pick = (metric: string) =>
    entries
      .filter((e) => e.date === date && e.metric === metric)
      .reduce((sum, e) => sum + (Number(e.value) || 0), 0);
  const water = entries.filter((entry) => entry.date === date && entry.metric === "water_ml")
    .reduce((sum, entry) => sum + (Number(entry.value) || 0) * (entry.unit === "l" ? 1000 : 1), 0);
  return {
    sleep: pick("sleep_duration"),
    mood: pick("mood"),
    water,
    learning: pick("study_minutes"),
  };
}

export default function TrackScreen() {
  const db = useDB();
  const entries = useEntries();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [quick, setQuick] = useState<Quick>(null);

  const today = iso(new Date());
  const yesterday = iso(addDays(new Date(), -1));
  const t = dayTotals(entries, today);
  const y = dayTotals(entries, yesterday);

  const weekStart = useMemo(() => startOfWeek(new Date()), []);
  const weekTrainings = db.trainings.filter((x) => x.date >= iso(weekStart)).length;
  const openTasks = db.tasks.filter((x) => !x.done).length;

  const sleepLabel = t.sleep > 0 ? formatHours(t.sleep) : "—";
  const sleepDiff = t.sleep > 0 && y.sleep > 0 ? t.sleep - y.sleep : null;

  return (
    <View style={s.root}>
      <ScrollView
        contentContainerStyle={[s.content, { paddingTop: insets.top + space.xl }]}
        showsVerticalScrollIndicator={false}
      >
        <View>
          <Text style={s.date}>
            {WDL[new Date().getDay()]}, {new Date().getDate()}. {MONTHS[new Date().getMonth()]}
          </Text>
          <Text style={s.h1}>Tracken</Text>
        </View>

        <Pressable
          style={s.cta}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            router.push("/checkin");
          }}
        >
          <Text style={s.ctaTitle}>Check-in starten</Text>
          <Text style={s.ctaSub}>Schlaf, Stimmung, Energie · 30 Sekunden</Text>
        </Pressable>

        <View style={s.quickRow}>
          {(
            [
              ["training", "+ Training"],
       ["water", "+ Wasser"],
       ["learning", "+ Lernen"],
              ["money", "+ Geld"],
            ] as [Exclude<Quick, null>, string][]
          ).map(([key, label]) => (
            <Pressable key={key} style={s.quickBtn} onPress={() => setQuick(key)}>
              <Text style={s.quickText}>{label}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable onPress={() => router.push("/today")}>
          <Text style={s.h2}>Heute gespeichert</Text>
        </Pressable>

        <View style={s.grid}>
          <Pressable style={[s.tile, s.tileWide]} onPress={() => router.push("/today")}>
            <Text style={s.tileLabel}>Schlaf</Text>
            <BigNumber>{sleepLabel}</BigNumber>
            <Text style={s.tileSub}>{diffText(sleepDiff)}</Text>
          </Pressable>

          <Pressable style={s.tile} onPress={() => router.push("/today")}>
            <Text style={s.tileLabel}>Stimmung</Text>
            <BigNumber>{t.mood > 0 ? `${t.mood}/5` : "—"}</BigNumber>
            <Text style={s.tileSub}>{y.mood > 0 ? `gestern ${y.mood}` : "noch nichts"}</Text>
          </Pressable>

          <Pressable style={s.tile} onPress={() => router.push("/today")}>
            <Text style={s.tileLabel}>Wasser</Text>
            <BigNumber>{t.water > 0 ? formatWater(t.water) : "—"}</BigNumber>
            <Text style={s.tileSub}>Ziel 2,5 l</Text>
          </Pressable>

          <Pressable style={s.tile} onPress={() => router.push("/training")}>
            <Text style={s.tileLabel}>Training</Text>
            <BigNumber>{weekTrainings}</BigNumber>
            <Text style={s.tileSub}>diese Woche</Text>
          </Pressable>

          <Pressable style={s.tile} onPress={() => router.push("/profile")}>
            <Text style={s.tileLabel}>Aufgaben</Text>
            <BigNumber>{openTasks}</BigNumber>
            <Text style={s.tileSub}>offen</Text>
          </Pressable>
        </View>
      </ScrollView>

      <QuickSheet quick={quick} entries={entries} onClose={() => setQuick(null)} />
    </View>
  );
}

function QuickSheet({ quick, entries, onClose }: { quick: Quick; entries: any[]; onClose: () => void }) {
  const [value, setValue] = useState<unknown>("");
  const { registry } = useRegistry();
  if (!quick) return null;
  const metricId = quick === "training" ? "workout_minutes" : quick === "water" ? "water_ml" : quick === "learning" ? "study_minutes" : "expense";
  const metric = registry?.metrics.find((item) => item.id === metricId);
  const title = quick === "training" ? "Training" : quick === "water" ? "Wasser" : quick === "learning" ? "Lernen" : "Geld";

  async function save() {
    if (!metric || !hasMetricValue(value)) return;
    const date = iso(new Date());
    const parsed = parseMetricValue(metric, value);
    if (parsed === null || parsed === "") return;
    try {
      if (quick === "training" && typeof parsed === "number") addTraining({ kind: "run", date, duration: parsed });
      const current = [...entries].reverse().find((entry) => entry.date === date && entry.metric === metricId);
      const increment = typeof parsed === "number" && (quick === "water" || quick === "learning");
      const previous = quick === "water" && current?.unit === "ml" ? Number(current.value) / 1000 : Number(current?.value) || 0;
      const savedValue = increment ? (Number(parsed) + previous) : parsed;
      const id = quick === "money" || quick === "training" ? `${date}:${metricId}:${Date.now()}` : `${date}:${metricId}`;
      await pushEntry({ id, category: metric.category, metric: metric.id, value: savedValue, unit: metric.unit, date, source: "manual" });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setValue("");
      onClose();
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose}>
        <Pressable style={[s.sheet, { paddingBottom: space.xxxl }]} onPress={() => {}}>
          <Text style={s.sheetTitle}>{title} erfassen</Text>
          {metric ? <MetricInput metric={metric} value={value} onChange={setValue} /> : <Text style={{ color: colors.textDim }}>Registry wird geladen ?</Text>}
          <View style={{ height: space.lg }} />
          <Pressable disabled={!metric} style={s.saveBtn} onPress={save}>
            <Text style={s.saveText}>Speichern</Text>
          </Pressable>
          <Pressable onPress={onClose} style={{ paddingVertical: space.md, alignItems: "center" }}>
            <Text style={{ color: colors.textDim, fontFamily: fonts.medium }}>Abbrechen</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function formatHours(h: number) {
  const total = Math.round(h * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function formatWater(ml: number) {
  return `${(ml / 1000).toFixed(1).replace(".", ",")} l`;
}

function diffText(diff: number | null) {
  if (diff === null) return "gestern keine Angabe";
  const mins = Math.round(diff * 60);
  if (mins === 0) return "wie gestern";
  return `${mins > 0 ? "+" : "−"}${formatHours(Math.abs(diff))} zu gestern`;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.lg },
  date: { fontSize: 13, fontFamily: fonts.medium, color: colors.textDim },
  h1: { fontSize: 28, fontFamily: fonts.bold, color: colors.text, marginTop: 4 },
  cta: {
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    padding: space.xl,
    gap: 4,
  },
  ctaTitle: { color: colors.onAccent, fontSize: 20, fontFamily: fonts.bold },
  ctaSub: { color: colors.onAccent, fontSize: 13, fontFamily: fonts.regular, opacity: 0.95 },
  quickRow: { flexDirection: "row", gap: space.sm },
  quickBtn: {
    flex: 1,
    height: 56,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bg,
  },
  quickText: { fontSize: 12, fontFamily: fonts.semibold, color: colors.text },
  h2: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text, marginTop: space.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
  tile: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: 4,
  },
  tileWide: { width: "100%", flexGrow: 0, flexBasis: "auto" },
  tileLabel: { fontSize: 13, fontFamily: fonts.regular, color: colors.textDim },
  tileSub: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDim },
  backdrop: { flex: 1, backgroundColor: "rgba(16,18,22,0.45)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    padding: space.xl,
    gap: space.sm,
  },
  sheetTitle: { fontSize: 22, fontFamily: fonts.bold, color: colors.text, marginBottom: space.sm },

  saveBtn: {
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: { color: colors.onAccent, fontSize: 16, fontFamily: fonts.semibold },
});
