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
import { addTraining, useDB } from "@personalos/core";
import { useEntries, pushEntry } from "../../modules/core/api";
import { iso, WDL, MONTHS, addDays, startOfWeek } from "../../src/lib/date";

type Quick = "training" | "water" | "learning" | "money" | null;

function dayTotals(entries: any[], date: string) {
  const pick = (metric: string) =>
    entries
      .filter((e) => e.date === date && e.metric === metric)
      .reduce((sum, e) => sum + (Number(e.value) || 0), 0);
  return {
    sleep: pick("sleep_duration"),
    mood: pick("mood"),
    water: pick("water_ml"),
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

      <QuickSheet quick={quick} onClose={() => setQuick(null)} />
    </View>
  );
}

function QuickSheet({ quick, onClose }: { quick: Quick; onClose: () => void }) {
  const [value, setValue] = useState("");
  const [minutes, setMinutes] = useState("30");
  const [note, setNote] = useState("");

  if (!quick) return null;
  const title =
    quick === "training"
      ? "Training"
      : quick === "water"
        ? "Wasser"
        : quick === "learning"
          ? "Lernen"
          : "Geld";

  async function save() {
    const date = iso(new Date());
    const n = Number(value.replace(",", "."));
    try {
      if (quick === "training") {
        addTraining({ kind: "run", date, duration: Number(minutes) || 30 });
        await pushEntry({ id: `${date}:workout_minutes`, category: "fitness", metric: "workout_minutes", value: Number(minutes) || 30, unit: "min", date, source: "manual" });
      } else if (quick === "water") {
        if (!n) return;
        await pushEntry({ id: `${date}:water_ml`, category: "nutrition", metric: "water_ml", value: n, unit: "ml", date, source: "manual" });
      } else if (quick === "learning") {
        if (!n) return;
        await pushEntry({ id: `${date}:study_minutes`, category: "school", metric: "study_minutes", value: n, unit: "min", date, source: "manual" });
      } else {
        if (!n) return;
        await pushEntry({ id: `${date}:expense:${Date.now()}`, category: "finance", metric: "expense", value: n, unit: "eur", date, source: "manual", note: note.trim() || undefined });
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setValue("");
      setNote("");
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
          {quick === "training" ? (
            <>
       <Text style={s.fieldLabel}>Dauer in Minuten</Text>
              <TextInput value={minutes} onChangeText={setMinutes} keyboardType="number-pad" style={s.input} placeholder="30" placeholderTextColor={colors.textFaint} />
            </>
          ) : (
            <>
              <Text style={s.fieldLabel}>{quick === "water" ? "Milliliter" : quick === "learning" ? "Minuten" : "Betrag in Euro"}</Text>
              <TextInput value={value} onChangeText={setValue} keyboardType="decimal-pad" style={s.input} placeholder={quick === "water" ? "250" : quick === "learning" ? "45" : "12,50"} placeholderTextColor={colors.textFaint} />
              {quick === "money" ? (
         <>
           <Text style={s.fieldLabel}>Notiz (optional)</Text>
           <TextInput value={note} onChangeText={setNote} style={s.input} placeholder="Wofür?" placeholderTextColor={colors.textFaint} />
         </>
              ) : null}
            </>
          )}
          <View style={{ height: space.lg }} />
          <Pressable style={s.saveBtn} onPress={save}>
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
  fieldLabel: { fontSize: 13, fontFamily: fonts.medium, color: colors.textDim, marginTop: space.sm },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: 16,
    fontFamily: fonts.regular,
    color: colors.text,
  },
  saveBtn: {
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: { color: colors.onAccent, fontSize: 16, fontFamily: fonts.semibold },
});
