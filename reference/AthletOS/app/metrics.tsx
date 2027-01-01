import React, { useEffect, useMemo, useState } from "react";
import {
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
import { colors, fonts, radius, space } from "../src/theme";
import { useEntries, useRegistry, saveCheckin } from "@personalos/core";
import { iso } from "../src/lib/date";
import { MetricInput } from "../src/components/MetricInput";
import { SleepInput } from "../src/components/SleepInput";
import { parseMetricValue, parseStoredValue } from "../src/lib/metricValues";
import { nightDuration } from "../src/lib/sleep";

/**
 * Alle manuell erfassbaren Messwerte durchsuchen und für einen Tag speichern.
 * Dieselben Werte, die im Check-in erfasst werden, erscheinen hier vorab
 * gefüllt – eine gemeinsame Speicherquelle (entries), kein getrennter Store.
 */
export default function MetricsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { registry } = useRegistry();
  const entries = useEntries();
  const [date, setDate] = useState(iso(new Date()));
  const [query, setQuery] = useState("");
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [sleepBed, setSleepBed] = useState("23:00");
  const [sleepWake, setSleepWake] = useState("07:00");
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const list = (registry?.metrics ?? []).filter(
      (m) =>
        m.enabled &&
        m.sources.includes("manual") &&
        !["automatic", "computed"].includes(m.input_component ?? ""),
    );
    const q = query.trim().toLowerCase();
    const filtered = q
      ? list.filter((m) =>
          `${m.name} ${m.id} ${m.category}`.toLowerCase().includes(q),
        )
      : list;
    return filtered;
  }, [registry, query]);

  // Gespeicherte Werte des gewählten Tages vorab füllen (Check-in + hier sind dieselben).
  useEffect(() => {
    const next: Record<string, unknown> = {};
    for (const e of entries) {
      if (e.date !== date || e.source !== "manual" || !e.metric) continue;
      next[e.metric] = parseStoredValue(e.value);
    }
    setValues(next);
    if (typeof next.bedtime === "string") setSleepBed(next.bedtime);
    if (typeof next.wake_time === "string") setSleepWake(next.wake_time);
  }, [entries, date]);

  const duration = nightDuration({ bedtime: sleepBed, wake: sleepWake });

  async function save() {
    setError(null);
    const payload: Record<string, any[]> = {};
    for (const [metricId, raw] of Object.entries(values)) {
      if (raw === "" || raw === undefined) continue;
      const m = registry?.metrics.find((x) => x.id === metricId);
      if (!m) continue;
      const parsed = parseMetricValue(m, raw);
      if (parsed === null || parsed === "") continue;
      (payload[m.category] ??= []).push({
        metric: metricId,
        value: parsed,
        unit: m.unit,
      });
    }
    // Schlafwerte kommen aus der gemeinsamen Schlaf-Eingabe (Dauer berechnet).
    payload.sleep = [
      { metric: "bedtime", value: sleepBed, unit: "time" },
      { metric: "wake_time", value: sleepWake, unit: "time" },
      {
        metric: "sleep_duration",
        value: Math.round((duration.minutes / 60) * 100) / 100,
        unit: "h",
      },
    ];
    const count = Object.values(payload).reduce(
      (n, list) => n + list.length,
      0,
    );
    if (!count) {
      setError("Fülle mindestens einen Wert aus.");
      return;
    }
    try {
      await saveCheckin(date, payload);
      setSavedCount(count);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
    } catch {
      setError("Speichern fehlgeschlagen. Bitte erneut versuchen.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
        () => {},
      );
    }
  }

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[s.content, { paddingTop: insets.top + space.xl }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={s.back}>‹ Zurück</Text>
        </Pressable>
        <Text style={s.kicker}>Alle manuellen Messwerte</Text>
        <Text style={s.h1}>Durchsuchen</Text>
      </View>

      <View>
        <Text style={s.fieldLabel}>Tag</Text>
        <TextInput
          value={date}
          onChangeText={setDate}
          placeholder="JJJJ-MM-TT"
          placeholderTextColor={colors.textFaint}
          style={s.search}
        />
      </View>

      {"sleep" in (registry?.categories ?? {}) ? (
        <View style={s.sleepBox}>
          <Text style={s.kicker}>Schlaf</Text>
          <SleepInput
            date={date}
            bedtime={sleepBed}
            wake={sleepWake}
            onChange={(patch) => {
              if (patch.date !== undefined) setDate(patch.date);
              if (patch.bedtime !== undefined) setSleepBed(patch.bedtime);
              if (patch.wake !== undefined) setSleepWake(patch.wake);
            }}
          />
        </View>
      ) : null}

      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Metrik suchen (z. B. Wasser, Stimmung, Gewicht)"
        placeholderTextColor={colors.textFaint}
        style={s.search}
      />

      <Text style={s.count}>
        {registry
          ? `${metrics.length} von ${registry.metrics.filter((m) => m.enabled && m.sources.includes("manual")).length} manuellen Werten · gespeicherte Werte sind vorab gefüllt`
          : "Registry wird geladen …"}
      </Text>

      {metrics.map((m) => (
        <View key={m.id} style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{m.name}</Text>
            <Text style={s.unit}>
              {m.category} · {m.unit}
            </Text>
          </View>
          <View style={{ flex: 1.4 }}>
            <MetricInput
              metric={m}
              value={values[m.id]}
              onChange={(v) => setValues((old) => ({ ...old, [m.id]: v }))}
            />
          </View>
        </View>
      ))}

      {error ? (
        <View style={s.errorBox}>
          <Text style={s.errorText}>{error}</Text>
        </View>
      ) : null}
      {savedCount !== null ? (
        <View style={s.savedBox}>
          <Text style={s.savedText}>
            ✓ {savedCount} Werte für {date} gespeichert
          </Text>
        </View>
      ) : null}

      <Pressable style={s.saveBtn} onPress={save}>
        <Text style={s.saveText}>Werte speichern</Text>
      </Pressable>
      <Text style={s.note}>
        Automatisch erfassbare Messwerte werden nicht abgefragt. Was du hier
        oder im Check-in speicherst, erscheint in „Heute gespeichert“.
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: {
    paddingHorizontal: space.xl,
    paddingBottom: space.xxxl,
    gap: space.md,
  },
  back: {
    fontSize: 14,
    fontFamily: fonts.medium,
    color: colors.accent,
    marginBottom: space.sm,
  },
  kicker: { fontSize: 13, fontFamily: fonts.medium, color: colors.textDim },
  h1: {
    fontSize: 28,
    fontFamily: fonts.bold,
    color: colors.text,
    marginTop: 4,
  },
  sleepBox: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.sm,
  },
  fieldLabel: {
    fontSize: 12,
    fontFamily: fonts.medium,
    color: colors.textDim,
    marginBottom: space.xs,
  },
  search: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: 15,
    fontFamily: fonts.regular,
    color: colors.text,
  },
  count: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDim },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  label: { fontSize: 15, fontFamily: fonts.medium, color: colors.text },
  unit: {
    fontSize: 12,
    fontFamily: fonts.regular,
    color: colors.textDim,
    marginTop: 2,
  },
  errorBox: {
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
    padding: space.md,
  },
  errorText: { color: colors.danger, fontFamily: fonts.medium, fontSize: 13 },
  savedBox: {
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
    padding: space.md,
  },
  savedText: { color: colors.success, fontFamily: fonts.bold, fontSize: 14 },
  saveBtn: {
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
    marginTop: space.sm,
  },
  saveText: {
    color: colors.onAccent,
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  note: {
    fontSize: 12,
    fontFamily: fonts.regular,
    color: colors.textFaint,
    lineHeight: 18,
  },
});
