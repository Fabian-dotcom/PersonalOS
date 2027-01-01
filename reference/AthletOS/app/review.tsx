import React, { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, radius, space } from "../src/theme";
import { saveCheckin, useRegistry } from "@personalos/core";
import { useEntries } from "../modules/core/api";
import { MetricInput } from "../src/components/MetricInput";
import { hasMetricValue, parseMetricValue, parseStoredValue } from "../src/lib/metricValues";
import { iso } from "../src/lib/date";

type Frequency = "weekly" | "monthly" | "quarterly";
const TITLES: Record<Frequency, string> = { weekly: "Wochenrückblick", monthly: "Monatsreview", quarterly: "Quartalsreview" };

export default function ReviewScreen() {
  const params = useLocalSearchParams<{ frequency?: string }>();
  const frequency: Frequency = params.frequency === "monthly" || params.frequency === "quarterly" ? params.frequency : "weekly";
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { registry } = useRegistry();
  const entries = useEntries();
  const period = periodStart(frequency, new Date());
  const draftKey = `personalos.review.draft.${frequency}.${period}`;
  const metrics = useMemo(() => (registry?.metrics ?? []).filter((metric) => metric.enabled && metric.frequency === frequency && metric.sources.includes("manual") && !["automatic", "computed"].includes(metric.input_component ?? "")).sort((a, b) => ["core", "extended", "later"].indexOf(a.priority) - ["core", "extended", "later"].indexOf(b.priority)), [frequency, registry]);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [index, setIndex] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (hydrated || !metrics.length) return;
    const restored: Record<string, unknown> = {};
    for (const entry of entries) if (entry.date === period && entry.source === "manual" && entry.metric) restored[entry.metric] = parseStoredValue(entry.value);
    AsyncStorage.getItem(draftKey).then((raw) => {
      if (raw) Object.assign(restored, JSON.parse(raw));
      setValues(restored);
      setHydrated(true);
    }).catch(() => { setValues(restored); setHydrated(true); });
  }, [draftKey, entries, hydrated, metrics.length, period]);

  useEffect(() => { if (hydrated) AsyncStorage.setItem(draftKey, JSON.stringify(values)).catch(() => {}); }, [draftKey, hydrated, values]);

  const metric = metrics[index];
  const answered = metrics.filter((item) => hasMetricValue(values[item.id])).length;

  async function next(skip = false) {
    if (saving) return;
    if (metric && !skip && hasMetricValue(values[metric.id])) {
      setSaving(true);
      try {
        const parsed = parseMetricValue(metric, values[metric.id]);
        if (parsed !== null && parsed !== "") await saveCheckin(period, { [metric.category]: [{ metric: metric.id, value: parsed, unit: metric.unit }] });
      }
      catch { Alert.alert("Entwurf gespeichert", "Die Antwort bleibt auf dem Handy und wird später synchronisiert."); }
      finally { setSaving(false); }
    }
    if (index + 1 < metrics.length) setIndex((current) => current + 1);
    else {
      await AsyncStorage.setItem(`personalos.review.done.${frequency}.${period}`, new Date().toISOString());
      await AsyncStorage.removeItem(draftKey);
      setFinished(true);
    }
  }

  if (!hydrated) return <View style={[s.page, { paddingTop: insets.top + space.xl }]}><Text style={s.title}>{TITLES[frequency]}</Text><Text style={s.body}>Review wird vorbereitet …</Text></View>;
  if (finished || metrics.length === 0) return <View style={[s.page, { paddingTop: insets.top + space.xl }]}><Text style={s.kicker}>{TITLES[frequency].toUpperCase()}</Text><Text style={s.title}>{metrics.length === 0 ? "Nichts fällig" : "Abgeschlossen"}</Text><Text style={s.body}>{metrics.length === 0 ? "Für diesen Zeitraum sind keine manuellen Fragen in der Registry eingetragen." : `${answered} Antworten gespeichert. Übersprungene Felder bleiben offen.`}</Text><Pressable style={s.primary} onPress={() => router.back()}><Text style={s.primaryText}>Zurück zu Mehr</Text></Pressable></View>;

  return <ScrollView style={s.root} contentContainerStyle={[s.page, { paddingTop: insets.top + space.xl }]} keyboardShouldPersistTaps="handled">
    <Text style={s.kicker}>{TITLES[frequency].toUpperCase()} · {period}</Text>
    <Text style={s.title}>{metric?.name}</Text>
    <Text style={s.body}>{index + 1} von {metrics.length} Fragen · {answered} beantwortet</Text>
    <View style={s.progressTrack}><View style={[s.progressFill, { width: `${((index + 1) / metrics.length) * 100}%` }]} /></View>
    <View style={s.question}><Text style={s.category}>{registry?.categories[metric?.category ?? ""] ?? metric?.category}</Text><MetricInput metric={metric} value={values[metric.id]} onChange={(value) => setValues((old) => ({ ...old, [metric.id]: value }))} /></View>
    <View style={s.actions}><Pressable onPress={() => next(true)} style={s.skip}><Text style={s.skipText}>Überspringen</Text></Pressable><Pressable disabled={saving} onPress={() => next(false)} style={s.primary}><Text style={s.primaryText}>{saving ? "Speichert …" : index + 1 === metrics.length ? "Review abschließen" : "Weiter"}</Text></Pressable></View>
    {index > 0 ? <Pressable onPress={() => setIndex((current) => Math.max(0, current - 1))}><Text style={s.back}>← Vorherige Frage</Text></Pressable> : null}
  </ScrollView>;
}

function periodStart(frequency: Frequency, date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (frequency === "weekly") start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (frequency === "monthly") start.setDate(1);
  if (frequency === "quarterly") { start.setMonth(Math.floor(start.getMonth() / 3) * 3, 1); }
  return iso(start);
}

const s = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.bg }, page: { flexGrow: 1, backgroundColor: colors.bg, paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.md }, kicker: { color: colors.textDim, fontFamily: fonts.medium, fontSize: 12, letterSpacing: 0.5 }, title: { color: colors.text, fontFamily: fonts.bold, fontSize: 28 }, body: { color: colors.textDim, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 }, progressTrack: { height: 3, backgroundColor: colors.border, marginTop: space.sm }, progressFill: { height: 3, backgroundColor: colors.accent }, question: { flex: 1, paddingTop: space.xl, gap: space.md }, category: { color: colors.textFaint, fontFamily: fonts.medium, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.6 }, actions: { gap: space.sm, marginTop: space.xl }, skip: { padding: space.md, alignItems: "center" }, skipText: { color: colors.textDim, fontFamily: fonts.medium }, primary: { backgroundColor: colors.accent, padding: space.lg, borderRadius: radius.md, alignItems: "center" }, primaryText: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 15 }, back: { color: colors.accent, fontFamily: fonts.medium, textAlign: "center", padding: space.md } });
