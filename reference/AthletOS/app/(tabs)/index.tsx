import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import { daySummary, formatSleep, formatVolume } from "../../src/lib/todayValues";

type Quick = "training" | "water" | "learning" | "money" | null;

export default function TrackScreen() {
  const db = useDB();
  const entries = useEntries();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [quick, setQuick] = useState<Quick>(null);

  const today = iso(new Date());
  const yesterday = iso(addDays(new Date(), -1));
  const t = daySummary(entries, today);
  const y = daySummary(entries, yesterday);

  const weekStart = useMemo(() => startOfWeek(new Date()), []);
  const weekTrainings = db.trainings.filter((x) => x.date >= iso(weekStart)).length;
  const openTasks = db.tasks.filter((x) => !x.done).length;

  const sleepLabel = t.sleep !== null ? formatSleep(t.sleep) : "—";
  const sleepDiff = t.sleep !== null && y.sleep !== null ? t.sleep - y.sleep : null;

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
            <BigNumber>{t.mood !== null ? `${t.mood}/10` : "—"}</BigNumber>
            <Text style={s.tileSub}>{y.mood !== null ? `gestern ${y.mood}` : "noch nichts"}</Text>
          </Pressable>

          <Pressable style={s.tile} onPress={() => router.push("/today")}>
            <Text style={s.tileLabel}>Wasser</Text>
            <BigNumber>{t.water !== null ? formatVolume(t.water) : "—"}</BigNumber>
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
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [editMode, setEditMode] = useState(false);
  const [moneyKind, setMoneyKind] = useState<"expense" | "income">("expense");
  const { registry } = useRegistry();
  if (!quick) return null;
  const metricId =
    quick === "training" ? "workout_minutes" :
    quick === "water" ? "water_ml" :
    quick === "learning" ? "study_minutes" :
    moneyKind === "income" ? "income" : "expense";
  const metric = registry?.metrics.find((item) => item.id === metricId);
  const title = quick === "training" ? "Training" : quick === "water" ? "Wasser" : quick === "learning" ? "Lernen" : moneyKind === "income" ? "Einnahme" : "Ausgabe";
  const date = iso(new Date());

  // Aktueller Stand heute (für +Wasser / +Lernen sichtbar)
  const current = [...entries].reverse().find((entry) => entry.date === date && entry.metric === metricId);
  const currentWaterMl =
    quick === "water"
      ? (current?.unit === "ml" ? Number(current.value) : current?.unit === "l" ? Number(current.value) * 1000 : Number(current?.value ?? 0)) || 0
      : 0;
  const currentLearning = quick === "learning" ? Number(current?.value ?? 0) || 0 : 0;

  async function addWater(ml: number) {
    const m = registry?.metrics.find((x) => x.id === "water_ml");
    if (!m) return;
    const next = Math.round(currentWaterMl + ml);
    try {
      await pushEntry({ id: `${date}:water_ml`, category: m.category, metric: m.id, value: next, unit: "ml", date, source: "manual" });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onClose();
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    }
  }

  async function saveMoney() {
    const m = registry?.metrics.find((x) => x.id === metricId);
    const n = Number(amount.replace(",", "."));
    if (!m || !Number.isFinite(n) || n <= 0) return;
    try {
      await pushEntry({
        id: `${date}:${metricId}:${Date.now()}`,
        category: m.category,
        metric: m.id,
        value: Math.round(n * 100) / 100,
        unit: "eur",
        date,
        source: "manual",
        note: note.trim() || undefined,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setAmount("");
      setNote("");
      onClose();
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    }
  }

  async function save() {
    if (!metric || !hasMetricValue(value)) return;
    const parsed = parseMetricValue(metric, value);
    if (parsed === null || parsed === "") return;
    try {
      if (quick === "training" && typeof parsed === "number") addTraining({ kind: "run", date, duration: parsed });
      const previous = Number(current?.value) || 0;
      const isIncrement = (quick === "water" || quick === "learning") && typeof parsed === "number";
      const savedValue = isIncrement ? previous + parsed : parsed;
      const savedUnit = quick === "water" ? metric.unit === "l" ? "l" : "ml" : metric.unit;
      const id = quick === "training" ? `${date}:${metricId}:${Date.now()}` : `${date}:${metricId}`;
      await pushEntry({ id, category: metric.category, metric: metric.id, value: savedValue, unit: savedUnit, date, source: "manual" });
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

          {quick === "water" ? (
            <>
              <View style={s.currentBox}>
                <Text style={s.currentLabel}>Heute gespeichert</Text>
                <Text style={s.currentValue}>{formatVolume(currentWaterMl)}</Text>
              </View>
              {!editMode ? (
                <>
                  <View style={{ flexDirection: "row", gap: space.sm, marginTop: space.sm }}>
                    <Pressable style={s.quickAdd} onPress={() => addWater(250)}>
                      <Text style={s.quickAddText}>+ Glas (250 ml)</Text>
                    </Pressable>
                    <Pressable style={s.quickAdd} onPress={() => addWater(50)}>
                      <Text style={s.quickAddText}>+ 50 ml</Text>
                    </Pressable>
                  </View>
                  <Pressable onPress={() => setEditMode(true)} style={{ alignItems: "center", paddingVertical: space.md }}>
                    <Text style={{ color: colors.textDim, fontFamily: fonts.medium }}>Stand bearbeiten (Gesamtmenge in ml)</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Text style={{ color: colors.textDim, fontFamily: fonts.regular, fontSize: 13, marginTop: space.sm }}>Gesamtmenge heute in ml</Text>
                  <TextInput
                    value={String(value ?? "")}
                    onChangeText={setValue}
                    keyboardType="number-pad"
                    placeholder={String(Math.round(currentWaterMl))}
                    placeholderTextColor={colors.textFaint}
                    style={s.input}
                  />
                  <Pressable
                    style={s.saveBtn}
                    onPress={async () => {
                      const m = registry?.metrics.find((x) => x.id === "water_ml");
                      const n = Number(String(value ?? "").replace(",", "."));
                      if (!m || !Number.isFinite(n)) return;
                      await pushEntry({ id: `${date}:water_ml`, category: m.category, metric: m.id, value: Math.round(n), unit: "ml", date, source: "manual" });
                      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                      setValue("");
                      setEditMode(false);
                      onClose();
                    }}
                  >
                    <Text style={s.saveText}>Speichern</Text>
                  </Pressable>
                  <Pressable onPress={() => { setEditMode(false); setValue(""); }} style={{ alignItems: "center", paddingVertical: space.md }}>
                    <Text style={{ color: colors.textDim, fontFamily: fonts.medium }}>Abbrechen</Text>
                  </Pressable>
                </>
              )}
            </>
          ) : quick === "money" ? (
            <>
              <View style={{ flexDirection: "row", gap: space.sm, marginBottom: space.sm }}>
                {(["expense", "income"] as const).map((kind) => {
                  const on = moneyKind === kind;
                  return (
                    <Pressable key={kind} onPress={() => setMoneyKind(kind)} style={[s.kindChip, on && s.kindChipOn]}>
                      <Text style={[s.kindChipText, on && s.kindChipTextOn]}>
                        {kind === "expense" ? "Ausgabe" : "Einnahme"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={{ color: colors.textDim, fontFamily: fonts.regular, fontSize: 13 }}>Betrag in Euro</Text>
              <TextInput
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                placeholder="z. B. 12,50"
                placeholderTextColor={colors.textFaint}
                style={s.input}
              />
              <Text style={{ color: colors.textDim, fontFamily: fonts.regular, fontSize: 13, marginTop: space.sm }}>
                {moneyKind === "income" ? "Quelle (optional)" : "Kategorie (optional)"}
              </Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder={moneyKind === "income" ? "z. B. Taschengeld" : "z. B. Essen"}
                placeholderTextColor={colors.textFaint}
                style={s.input}
              />
              <View style={{ height: space.lg }} />
              <Pressable style={s.saveBtn} onPress={saveMoney}>
                <Text style={s.saveText}>Speichern</Text>
              </Pressable>
              <Pressable onPress={onClose} style={{ paddingVertical: space.md, alignItems: "center" }}>
                <Text style={{ color: colors.textDim, fontFamily: fonts.medium }}>Abbrechen</Text>
              </Pressable>
            </>
          ) : (
            <>
              {quick === "learning" ? (
                <Text style={{ color: colors.textDim, fontFamily: fonts.regular, fontSize: 13 }}>
                  Heute gespeichert: {Math.round(currentLearning)} min
                </Text>
              ) : null}
              {metric ? <MetricInput metric={metric} value={value} onChange={setValue} /> : <Text style={{ color: colors.textDim }}>Registry wird geladen …</Text>}
              <View style={{ height: space.lg }} />
              <Pressable disabled={!metric} style={s.saveBtn} onPress={save}>
                <Text style={s.saveText}>{quick === "learning" ? "Hinzufügen" : "Speichern"}</Text>
              </Pressable>
              <Pressable onPress={onClose} style={{ paddingVertical: space.md, alignItems: "center" }}>
                <Text style={{ color: colors.textDim, fontFamily: fonts.medium }}>Abbrechen</Text>
              </Pressable>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function formatHours(h: number) {
  return formatSleep(h);
}

function formatWater(ml: number) {
  return formatVolume(ml);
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
  currentBox: { backgroundColor: colors.card, borderRadius: radius.md, padding: space.md, gap: 2 },
  currentLabel: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDim },
  currentValue: { fontFamily: fonts.num, fontSize: 34, color: colors.text },
  quickAdd: { flex: 1, height: 52, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" },
  quickAddText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  kindChip: { flex: 1, height: 40, borderRadius: radius.full, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" },
  kindChipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  kindChipText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textDim },
  kindChipTextOn: { color: colors.onAccent },
  input: { borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.md, fontSize: 16, fontFamily: fonts.regular, color: colors.text },
});
