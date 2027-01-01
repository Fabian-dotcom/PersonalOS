import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { colors, fonts, radius, space } from "../../src/theme";
import { saveCheckin, useDB } from "@personalos/core";
import { useEntries, useSyncStatus } from "../../modules/core/api";
import { iso, fmtTime } from "../../src/lib/date";

const pad2 = (n: number) => String(n).padStart(2, "0");

function parseTime(
  value: string | undefined,
  fallback: [number, number],
): [number, number] {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value ?? "");
  if (!m) return fallback;
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return [h, min];
}

/** Schlafdauer in Minuten, auch über Mitternacht. */
function sleepMinutes(bed: [number, number], wake: [number, number]) {
  const b = bed[0] * 60 + bed[1];
  const w = wake[0] * 60 + wake[1];
  const diff = w - b;
  return diff > 0 ? diff : diff + 24 * 60;
}

function formatDuration(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}:${pad2(m)}`;
}

export default function CheckinScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const db = useDB();
  const entries = useEntries();
  const sync = useSyncStatus();
  const today = iso(new Date());

  const settingsBed = parseTime(db.settings.bedTime, [23, 0]);
  const settingsWake = parseTime(db.settings.wakeTime, [7, 0]);

  const [bed, setBed] = useState<[number, number]>(settingsBed);
  const [wake, setWake] = useState<[number, number]>(settingsWake);
  const [mood, setMood] = useState<number>(0);
  const [energy, setEnergy] = useState<number>(0);
  const [hydrated, setHydrated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Gespeicherte Werte von heute laden → Bearbeiten statt Neuanlage.
  useEffect(() => {
    if (hydrated) return;
    const todays = entries.filter((e) => e.date === today);
    if (!todays.length) {
      setHydrated(true);
      return;
    }
    const valueOf = (metric: string) =>
      todays.find((e) => e.metric === metric)?.value;
    const bt = valueOf("bedtime");
    const wt = valueOf("wake_time");
    if (typeof bt === "string") setBed(parseTime(bt, settingsBed));
    if (typeof wt === "string") setWake(parseTime(wt, settingsWake));
    const mv = Number(valueOf("mood"));
    if (mv >= 1 && mv <= 5) setMood(mv);
    const ev = Number(valueOf("energy_level"));
    if (ev >= 1 && ev <= 5) setEnergy(ev);
    setHydrated(true);
  }, [entries, today, hydrated, settingsBed, settingsWake]);

  const minutes = useMemo(() => sleepMinutes(bed, wake), [bed, wake]);
  const duration = formatDuration(minutes);
  const hasSavedToday = entries.some(
    (e) => e.date === today && e.metric === "sleep_duration",
  );

  function step(which: "bed" | "wake", unit: "h" | "m", delta: number) {
    Haptics.selectionAsync().catch(() => {});
    const setter = which === "bed" ? setBed : setWake;
    const source = which === "bed" ? bed : wake;
    if (unit === "h") {
      const h = (source[0] + delta + 24) % 24;
      setter([h, source[1]]);
    } else {
      const total = (source[0] * 60 + source[1] + delta + 24 * 60) % (24 * 60);
      setter([Math.floor(total / 60), total % 60]);
    }
    setSavedAt(null);
    setError(null);
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setError(null);
    const payload: Record<string, any[]> = {
      sleep: [
        {
          metric: "bedtime",
          value: `${pad2(bed[0])}:${pad2(bed[1])}`,
          unit: "time",
        },
        {
          metric: "wake_time",
          value: `${pad2(wake[0])}:${pad2(wake[1])}`,
          unit: "time",
        },
        {
          metric: "sleep_duration",
          value: Math.round((minutes / 60) * 100) / 100,
          unit: "h",
        },
      ],
    };
    if (mood > 0)
      payload.mood = [{ metric: "mood", value: mood, unit: "scale_1_5" }];
    if (energy > 0)
      payload.mood.push({
        metric: "energy_level",
        value: energy,
        unit: "scale_1_5",
      });

    try {
      await saveCheckin(today, payload);
      // Erst bestätigen, wenn das lokale Schreiben wirklich geklappt hat.
      setSavedAt(new Date());
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
    } catch {
      setError(
        "Speichern fehlgeschlagen. Deine Werte wurden nicht übernommen – bitte erneut versuchen.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
        () => {},
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[s.content, { paddingTop: insets.top + space.xl }]}
      showsVerticalScrollIndicator={false}
    >
      <View>
        <Text style={s.kicker}>Check-in</Text>
        <Text style={s.h1}>Dein Schlaf</Text>
      </View>

      <View style={s.timeGrid}>
        <TimePicker
          label="Ins Bett"
          value={bed}
          onStep={(unit, delta) => step("bed", unit, delta)}
        />
        <TimePicker
          label="Aufgestanden"
          value={wake}
          onStep={(unit, delta) => step("wake", unit, delta)}
        />
      </View>

      <View style={s.durationRow}>
        <Text style={s.durationLabel}>Schlafdauer</Text>
        <Text style={s.durationValue}>{duration}</Text>
      </View>

      <Text style={s.sectionTitle}>Stimmung</Text>
      <Scale
        label="Stimmung"
        value={mood}
        onChange={(v) => {
          setMood(v);
          setSavedAt(null);
        }}
      />

      <Text style={s.sectionTitle}>Energie</Text>
      <Scale
        label="Energie"
        value={energy}
        onChange={(v) => {
          setEnergy(v);
          setSavedAt(null);
        }}
      />

      {error ? (
        <View style={s.errorBox} accessibilityRole="alert">
          <Text style={s.errorText}>{error}</Text>
        </View>
      ) : null}

      {savedAt ? (
        <Pressable
          style={s.savedBox}
          onPress={() => router.push("/today")}
          accessibilityRole="button"
        >
          <Text style={s.savedTitle}>✓ Gespeichert um {fmtTime(savedAt)}</Text>
          <Text style={s.savedSub}>
            {duration} h Schlaf
            {hasSavedToday ? " · Auf dem Handy. Ansehen" : " · Ansehen"}
          </Text>
          <Text style={s.syncLine}>
            {sync.pending > 0
              ? `${sync.pending} Änderung${sync.pending === 1 ? "" : "en"} warten auf Server-Sync`
              : "Mit Server abgeglichen"}
          </Text>
        </Pressable>
      ) : (
        <Pressable
          style={[s.saveBtn, saving && { opacity: 0.6 }]}
          onPress={save}
          disabled={saving}
          accessibilityRole="button"
        >
          <Text style={s.saveText}>{saving ? "Speichert …" : "Speichern"}</Text>
        </Pressable>
      )}

      <Pressable style={s.allLink} onPress={() => router.push("/metrics")}>
        <Text style={s.allLinkText}>
          Alle manuellen Messwerte durchsuchen →
        </Text>
      </Pressable>
    </ScrollView>
  );
}

function TimePicker({
  label,
  value,
  onStep,
}: {
  label: string;
  value: [number, number];
  onStep: (unit: "h" | "m", delta: number) => void;
}) {
  return (
    <View
      style={s.timeCard}
      accessible
      accessibilityLabel={`${label} ${pad2(value[0])} Uhr ${pad2(value[1])}`}
    >
      <Text style={s.timeLabel}>{label}</Text>
      <View style={s.timeRow}>
        <Stepper
          unit="h"
          digits={pad2(value[0])}
          hint={`${label} Stunde`}
          onStep={(d) => onStep("h", d)}
        />
        <Text style={s.colon}>:</Text>
        <Stepper
          unit="m"
          digits={pad2(value[1])}
          hint={`${label} Minute`}
          onStep={(d) => onStep("m", d)}
        />
      </View>
    </View>
  );
}

function Stepper({
  unit,
  digits,
  hint,
  onStep,
}: {
  unit: "h" | "m";
  digits: string;
  hint: string;
  onStep: (delta: number) => void;
}) {
  return (
    <View style={s.stepperCol}>
      <Pressable
        style={s.stepperBtn}
        onPress={() => onStep(1)}
        accessibilityRole="button"
        accessibilityLabel={`${hint} mehr`}
      >
        <Text style={s.stepperArrow}>▲</Text>
      </Pressable>
      <Text style={s.stepperValue} accessibilityElementsHidden>
        {digits}
      </Text>
      <Pressable
        style={s.stepperBtn}
        onPress={() => onStep(-1)}
        accessibilityRole="button"
        accessibilityLabel={`${hint} weniger`}
      >
        <Text style={s.stepperArrow}>▼</Text>
      </Pressable>
    </View>
  );
}

function Scale({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <View style={s.scaleRow}>
      {[1, 2, 3, 4, 5].map((n) => {
        const on = value === n;
        return (
          <Pressable
            key={n}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onChange(on ? 0 : n);
            }}
            style={[s.scaleBtn, on && s.scaleBtnOn]}
            accessibilityRole="button"
            accessibilityLabel={`${label} ${n} von 5`}
            accessibilityState={{ selected: on }}
          >
            <Text style={[s.scaleText, on && s.scaleTextOn]}>{n}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: {
    paddingHorizontal: space.xl,
    paddingBottom: space.xxxl,
    gap: space.lg,
  },
  kicker: { fontSize: 13, fontFamily: fonts.medium, color: colors.textDim },
  h1: {
    fontSize: 28,
    fontFamily: fonts.bold,
    color: colors.text,
    marginTop: 4,
  },
  timeGrid: { flexDirection: "row", gap: space.md },
  timeCard: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space.md,
    alignItems: "center",
    gap: space.xs,
  },
  timeLabel: { fontSize: 13, fontFamily: fonts.regular, color: colors.textDim },
  timeRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
  colon: { fontSize: 28, fontFamily: fonts.bold, color: colors.text },
  stepperCol: { width: 56, alignItems: "stretch", gap: 2 },
  stepperBtn: {
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperArrow: { fontSize: 14, color: colors.text },
  stepperValue: {
    textAlign: "center",
    fontFamily: fonts.num,
    fontSize: 40,
    lineHeight: 44,
    color: colors.text,
  },
  durationRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: space.md,
  },
  durationLabel: {
    fontSize: 15,
    fontFamily: fonts.regular,
    color: colors.textDim,
  },
  durationValue: {
    fontFamily: fonts.num,
    fontSize: 48,
    lineHeight: 52,
    color: colors.text,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: fonts.bold,
    color: colors.text,
    marginBottom: -space.xs,
  },
  scaleRow: { flexDirection: "row", gap: space.sm },
  scaleBtn: {
    flex: 1,
    height: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bg,
  },
  scaleBtnOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  scaleText: { fontFamily: fonts.semibold, fontSize: 18, color: colors.text },
  scaleTextOn: { color: colors.onAccent },
  errorBox: {
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
  },
  errorText: { color: colors.danger, fontFamily: fonts.medium, fontSize: 13 },
  savedBox: {
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: 4,
  },
  savedTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.success },
  savedSub: { fontFamily: fonts.regular, fontSize: 13, color: colors.success },
  syncLine: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.success,
    opacity: 0.75,
  },
  saveBtn: {
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: {
    color: colors.onAccent,
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  allLink: { alignItems: "center", paddingVertical: space.md },
  allLinkText: { color: colors.accent, fontFamily: fonts.medium, fontSize: 14 },
});
