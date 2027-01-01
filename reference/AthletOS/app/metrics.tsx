import React, { useMemo, useState } from "react";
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
import { useRegistry, saveCheckin } from "@personalos/core";
import { iso } from "../src/lib/date";

/**
 * Alle manuell erfassbaren Messwerte durchsuchen und für heute speichern.
 * Ersetzt die frühere „Alle manuellen Messwerte durchsuchen"-Ansicht im Check-in.
 */
export default function MetricsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { registry } = useRegistry();
  const [query, setQuery] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = iso(new Date());

  const metrics = useMemo(() => {
    const list = (registry?.metrics ?? []).filter(
      (m) => m.enabled && m.sources.includes("manual"),
    );
    const q = query.trim().toLowerCase();
    const filtered = q
      ? list.filter((m) =>
          `${m.name} ${m.id} ${m.category}`.toLowerCase().includes(q),
        )
      : list;
    return filtered.slice(0, 80);
  }, [registry, query]);

  async function save() {
    const payload: Record<string, any[]> = {};
    for (const [metricId, raw] of Object.entries(values)) {
      if (raw === "") continue;
      const m = registry?.metrics.find((x) => x.id === metricId);
      if (!m) continue;
      const value =
        m.type === "boolean"
          ? raw === "true"
          : m.type === "number" || m.type === "integer"
            ? Number(raw.replace(",", "."))
            : raw;
      if (typeof value === "number" && !Number.isFinite(value)) continue;
      (payload[m.category] ??= []).push({
        metric: metricId,
        value,
        unit: m.unit,
      });
    }
    const count = Object.values(payload).reduce(
      (n, list) => n + list.length,
      0,
    );
    if (!count) {
      setError("Fülle mindestens einen Wert aus.");
      return;
    }
    try {
      await saveCheckin(today, payload);
      setSavedCount(count);
      setError(null);
      setValues({});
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

      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Metrik suchen (z. B. Schlaf, Wasser, Stimmung)"
        placeholderTextColor={colors.textFaint}
        style={s.search}
      />

      <Text style={s.count}>
        {registry
          ? `${metrics.length} von ${registry.metrics.filter((m) => m.enabled && m.sources.includes("manual")).length} manuellen Werten`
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
          {m.type === "boolean" ? (
            <View style={s.choices}>
              {["Ja", "Nein"].map((label, i) => {
                const v = i === 0 ? "true" : "false";
                const on = values[m.id] === v;
                return (
                  <Pressable
                    key={v}
                    onPress={() =>
                      setValues((old) => ({ ...old, [m.id]: on ? "" : v }))
                    }
                    style={[s.choice, on && s.choiceOn]}
                  >
                    <Text style={[s.choiceText, on && s.choiceTextOn]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <TextInput
              value={values[m.id] ?? ""}
              onChangeText={(v) => setValues((old) => ({ ...old, [m.id]: v }))}
              keyboardType={m.type === "string" ? "default" : "decimal-pad"}
              placeholder={m.unit}
              placeholderTextColor={colors.textFaint}
              style={s.input}
            />
          )}
        </View>
      ))}

      {error ? (
        <View style={s.errorBox}>
          <Text style={s.errorText}>{error}</Text>
        </View>
      ) : null}
      {savedCount !== null ? (
        <View style={s.savedBox}>
          <Text style={s.savedText}>✓ {savedCount} Werte gespeichert</Text>
        </View>
      ) : null}

      <Pressable style={s.saveBtn} onPress={save}>
        <Text style={s.saveText}>Werte speichern</Text>
      </Pressable>
      <Text style={s.note}>
        Automatisch erfassbare Messwerte werden nicht abgefragt. Du kannst jeden
        Wert einzeln ausfüllen.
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
  input: {
    minWidth: 88,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: space.sm,
    paddingVertical: space.sm,
    fontSize: 15,
    fontFamily: fonts.regular,
    color: colors.text,
    textAlign: "right",
  },
  choices: { flexDirection: "row", gap: space.sm },
  choice: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  choiceOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  choiceText: { fontSize: 14, fontFamily: fonts.medium, color: colors.textDim },
  choiceTextOn: { color: colors.onAccent },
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
