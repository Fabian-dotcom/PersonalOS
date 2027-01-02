import React, { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, radius, space } from "../../src/theme";
import { registryCheckinSections, saveCheckin, useRegistry } from "@personalos/core";
import { useEntries } from "../../modules/core/api";
import { MetricInput } from "../../src/components/MetricInput";
import { SleepInput } from "../../src/components/SleepInput";
import { hasMetricValue, parseMetricValue, parseStoredValue } from "../../src/lib/metricValues";
import { iso, addDays } from "../../src/lib/date";
import { nightDuration } from "../../src/lib/sleep";
import { getDailyPhoto } from "../../src/lib/dailyPhoto";
import { DailyPhotoTask } from "../../src/components/DailyPhotoTask";

const parts = ["Morgen", "Mittag", "Abend"] as const;
type Part = (typeof parts)[number];
const partFor = (category: string): Part => ["sleep", "health"].includes(category) ? "Morgen" :
  ["school", "productivity", "time", "nutrition"].includes(category) ? "Mittag" : "Abend";

export default function CheckinScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const entries = useEntries();
  const { registry } = useRegistry();
  const today = iso(new Date());
  const draftKey = `personalos.checkin.draft.${today}`;
  const metrics = useMemo(() => registryCheckinSections().flatMap((section) => section.fields.map((field) => {
    const definition = registry?.metrics.find((metric) => metric.id === field.metric);
    return definition ? { ...definition, categoryLabel: section.title } : null;
  })).filter((metric): metric is NonNullable<typeof metric> => metric !== null), [registry]);
  const [part, setPart] = useState<Part>("Morgen");
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [sleepDate, setSleepDate] = useState<string>(today);
  const [sleepBed, setSleepBed] = useState<string>("23:00");
  const [sleepWake, setSleepWake] = useState<string>("07:00");
  const [sleepHydrated, setSleepHydrated] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated || !metrics.length) return;
    const existing: Record<string, unknown> = {};
    for (const entry of entries) if (entry.date === today && entry.source === "manual" && entry.metric) existing[entry.metric] = parseStoredValue(entry.value);
    AsyncStorage.getItem(draftKey).then((raw) => {
      if (raw) Object.assign(existing, JSON.parse(raw));
      setValues(existing);
      setHydrated(true);
    }).catch(() => { setValues(existing); setHydrated(true); });
  }, [draftKey, entries, hydrated, metrics, today]);

  // Schon gespeicherte Schlafwerte des gewählten Tages laden (gleiche Quelle wie „Heute gespeichert“).
  useEffect(() => {
    if (sleepHydrated) return;
    const day = entries.filter((e) => e.date === sleepDate && e.source === "manual");
    const bed = day.filter((e) => e.metric === "bedtime").pop()?.value;
    const wake = day.filter((e) => e.metric === "wake_time").pop()?.value;
    if (typeof bed === "string") setSleepBed(bed);
    if (typeof wake === "string") setSleepWake(wake);
    if (bed || wake) setSleepHydrated(true);
  }, [entries, sleepDate, sleepHydrated]);

  useEffect(() => {
    if (hydrated) AsyncStorage.setItem(draftKey, JSON.stringify(values)).catch(() => {});
  }, [draftKey, hydrated, values]);

  const visible = metrics.filter((metric) => partFor(metric.category) === part && metric.category !== "sleep");
  const recorded = metrics.filter((metric) => hasMetricValue(values[metric.id])).length;
  const sleepDuration = nightDuration({ bedtime: sleepBed, wake: sleepWake });

  async function save() {
    if (saving) return;
    const payload: Record<string, any[]> = {};
    for (const metric of metrics) {
      const raw = values[metric.id];
      if (!hasMetricValue(raw)) continue;
      const parsed = parseMetricValue(metric, raw);
      if (parsed === null || parsed === "") continue;
      (payload[metric.category] ??= []).push({ metric: metric.id, value: parsed, unit: metric.unit });
    }
    if (!Object.keys(payload).length) {
      // Schlaf allein zählt bereits als Check-in – Dauer wird aus den Zeiten berechnet.
      const sleepPayload: Record<string, any[]> = {
        sleep: [
          { metric: "bedtime", value: sleepBed, unit: "time" },
          { metric: "wake_time", value: sleepWake, unit: "time" },
          { metric: "sleep_duration", value: Math.round((sleepDuration.minutes / 60) * 100) / 100, unit: "h" },
        ],
      };
      await saveCheckin(sleepDate, sleepPayload);
      await AsyncStorage.setItem(`personalos.review.done.daily.${today}`, new Date().toISOString());
      await AsyncStorage.removeItem(draftKey);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert("Gespeichert", `Schlaf ${sleepDuration.label} h · auf dem Handy gespeichert.`, [{ text: "Heute ansehen", onPress: () => router.push("/today") }]);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      // Schlaf: Datum + Zeiten; die Dauer wird berechnet und mitgespeichert.
      const sleepPayload: Record<string, any[]> = {
        sleep: [
          { metric: "bedtime", value: sleepBed, unit: "time" },
          { metric: "wake_time", value: sleepWake, unit: "time" },
          { metric: "sleep_duration", value: Math.round((sleepDuration.minutes / 60) * 100) / 100, unit: "h" },
        ],
      };
      await saveCheckin(sleepDate, sleepPayload);
      if (Object.keys(payload).length) await saveCheckin(today, payload);
      await AsyncStorage.setItem(`personalos.review.done.daily.${today}`, new Date().toISOString());
      await AsyncStorage.removeItem(draftKey);
      const now = new Date();
      setSavedAt(now);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert(
        "Gespeichert",
        `${recorded} von ${metrics.length} Werten · um ${now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} auf dem Handy gespeichert und in „Heute gespeichert“ sichtbar.`,
        [{ text: "Heute ansehen", onPress: () => router.push("/today") }, { text: "Weiter bearbeiten" }],
      );
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setSaveError("Speichern fehlgeschlagen – deine Eingaben bleiben als Entwurf auf dem Handy gespeichert. Bitte erneut versuchen.");
    }
    finally { setSaving(false); }
  }

  return <ScrollView style={s.root} contentContainerStyle={[s.content, { paddingTop: insets.top + space.xl }]} keyboardShouldPersistTaps="handled">
    <Text style={s.kicker}>DAILY CHECK · {new Date().toLocaleDateString("de-DE", { day: "numeric", month: "long" })}</Text>
    <Text style={s.title}>Check-in</Text>
    <Text style={s.sub}>{recorded} von {metrics.length} Kernwerten · Eingaben bleiben als Entwurf gespeichert</Text>
    <View style={s.tabs}>{parts.map((item) => <Pressable key={item} onPress={() => setPart(item)} style={[s.tab, part === item && s.tabOn]}><Text style={[s.tabText, part === item && s.tabTextOn]}>{item}</Text></Pressable>)}</View>
    {part === "Morgen" ? (
      <View style={s.sleepBlock}>
        <Text style={s.category}>SCHLAF</Text>
        <SleepInput
          date={sleepDate}
          bedtime={sleepBed}
          wake={sleepWake}
          onChange={(patch) => {
            if (patch.date !== undefined) setSleepDate(patch.date);
            if (patch.bedtime !== undefined) setSleepBed(patch.bedtime);
            if (patch.wake !== undefined) setSleepWake(patch.wake);
            setSavedAt(null);
          }}
        />
      </View>
    ) : null}
    {part === "Morgen" ? (
      <View style={s.sleepBlock}>
        <Text style={s.category}>TAGESFOTO</Text>
        <DailyPhotoTask
          done={!!getDailyPhoto(today)}
          onOpenPhoto={() => router.push("/daily-photo")}
          onOpenTimeline={() => router.push("/timeline")}
        />
      </View>
    ) : null}
    {visible.map((metric) => <View key={metric.id} style={s.field}><Text style={s.category}>{metric.categoryLabel}</Text><MetricInput metric={metric} value={values[metric.id]} onChange={(value) => setValues((old) => ({ ...old, [metric.id]: value }))} /></View>)}
    {!visible.length ? <Text style={s.empty}>Für diesen Abschnitt sind keine täglichen Kernwerte vorgesehen.</Text> : null}
    {savedAt ? (
      <Pressable onPress={() => router.push("/today")} style={s.savedBox}>
        <Text style={s.savedText}>✓ Gespeichert um {savedAt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</Text>
        <Text style={s.savedSub}>{recorded} Werte · auf dem Handy gespeichert · Ansehen</Text>
      </Pressable>
    ) : null}
    {saveError ? (
      <View style={s.errorBox}><Text style={s.errorText}>{saveError}</Text></View>
    ) : null}
    <View style={s.actions}><Pressable onPress={() => part === "Abend" ? save() : setPart(parts[parts.indexOf(part) + 1])} style={s.skip}><Text style={s.skipText}>{part === "Abend" ? "Tag abschließen" : "Weiter zum nächsten Abschnitt"}</Text></Pressable><Pressable disabled={saving} onPress={save} style={s.save}><Text style={s.saveText}>{saving ? "Speichert …" : "Check-in speichern"}</Text></Pressable></View>
    <Pressable onPress={() => router.push("/metrics")}><Text style={s.all}>Einzelnen anderen Messwert erfassen →</Text></Pressable>
  </ScrollView>;
}

const s = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.bg }, content: { paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.md }, kicker: { color: colors.textDim, fontFamily: fonts.medium, fontSize: 12, letterSpacing: 0.4 }, title: { color: colors.text, fontFamily: fonts.bold, fontSize: 30 }, sub: { color: colors.textDim, fontFamily: fonts.regular, fontSize: 13 }, tabs: { flexDirection: "row", borderBottomWidth: 1, borderColor: colors.border, marginTop: space.sm }, tab: { paddingHorizontal: space.md, paddingVertical: space.md, borderBottomWidth: 2, borderColor: "transparent" }, tabOn: { borderColor: colors.accent }, tabText: { color: colors.textDim, fontFamily: fonts.medium, fontSize: 14 }, tabTextOn: { color: colors.text }, field: { paddingVertical: space.md, borderBottomWidth: 1, borderColor: colors.border, gap: space.sm }, sleepBlock: { paddingVertical: space.md, borderBottomWidth: 1, borderColor: colors.border, gap: space.sm }, category: { color: colors.textFaint, fontFamily: fonts.medium, fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase" }, empty: { color: colors.textDim, fontFamily: fonts.regular, paddingVertical: space.xl }, actions: { gap: space.sm, marginTop: space.md }, skip: { alignItems: "center", padding: space.md }, skipText: { color: colors.textDim, fontFamily: fonts.medium }, save: { padding: space.lg, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: "center" }, saveText: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 15 }, all: { color: colors.accent, fontFamily: fonts.medium, textAlign: "center", paddingVertical: space.lg }, savedBox: { borderRadius: radius.md, backgroundColor: colors.successSoft, paddingVertical: space.md, paddingHorizontal: space.lg, gap: 2 }, savedText: { color: colors.success, fontFamily: fonts.bold, fontSize: 14 }, savedSub: { color: colors.success, fontFamily: fonts.regular, fontSize: 12 }, errorBox: { borderRadius: radius.md, backgroundColor: colors.dangerSoft, padding: space.md }, errorText: { color: colors.danger, fontFamily: fonts.medium, fontSize: 13 } });
