import React, { useEffect, useMemo, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, radius, typography } from "../src/theme";
import { Button, Card } from "../src/components/ui";
import { Eyebrow, ScoreBar, Banner } from "../src/components/saniStyle";
import { saveCheckin, useDB } from "@personalos/core";
import { useEntries } from "../modules/core/api";
import { computeRecovery } from "../src/lib/recovery";
import { iso, addDays, fmtDate, WD } from "../src/lib/date";
import { BarChart } from "../src/components/charts";

/**
 * Recovery Center – liest und schreibt AUSSCHLIESSLICH die gemeinsamen
 * Messwerte (entries), dieselben wie Check-in und „Heute gespeichert“.
 * Kein separater db.recovery-Store mehr.
 *
 * Metriken (Registry):
 *  - sleepHours  → sleep_duration (h)
 *  - sleepQuality → sleep_quality_subjective (1–5)
 *  - fatigue      → energy_level (hier: Müdigkeit 1–5, 5 = sehr müde)
 *  - soreness     → muskelkater (1–5)
 *  - wellbeing    → mood (1–5)
 */

const SCALE = 5;

function toScale10to5(v: unknown): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(5, Math.max(1, Math.round(n / 2)));
}

function fromScale5to10(v: number): number {
  return Math.min(10, Math.max(1, Math.round(v * 2)));
}

function ScaleRow({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  hint?: string;
}) {
  return (
    <View style={s.scaleRow}>
      <Text style={s.scaleLabel}>{label}</Text>
      {hint ? <Text style={s.scaleHint}>{hint}</Text> : null}
      <View style={s.scaleDots}>
        {[1, 2, 3, 4, 5].map((v) => (
          <TouchableOpacity
            key={v}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onChange(v);
            }}
            activeOpacity={0.7}
            style={[
              s.scaleDot,
              v <= value && {
                backgroundColor: colors.accent,
                borderColor: colors.accent,
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

export default function RecoveryScreen() {
  const db = useDB();
  const entries = useEntries();
  const insets = useSafeAreaInsets();
  const today = iso(new Date());

  // Werte für heute aus den gemeinsamen Messwerten (entries)
  const todayEntries = useMemo(
    () => entries.filter((e) => e.date === today && e.metric),
    [entries, today],
  );
  const pick = (metric: string) =>
    todayEntries.filter((e) => e.metric === metric).pop()?.value;

  const [sleepHours, setSleepHours] = useState("");
  const [sleepQuality, setSleepQuality] = useState(3);
  const [fatigue, setFatigue] = useState(2);
  const [soreness, setSoreness] = useState(1);
  const [wellbeing, setWellbeing] = useState(3);
  const [saved, setSaved] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (hydrated) return;
    const sh = pick("sleep_duration");
    if (sh !== undefined && sh !== null) setSleepHours(String(sh));
    const sq = toScale10to5(pick("sleep_quality_subjective"));
    if (sq) setSleepQuality(sq);
    const en = toScale10to5(pick("energy_level"));
    if (en) setFatigue(en);
    const mk = toScale10to5(pick("muskelkater"));
    if (mk) setSoreness(mk);
    const mo = toScale10to5(pick("mood"));
    if (mo) setWellbeing(mo);
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, today]);

  const draft = useMemo(
    () => ({
      date: today,
      sleepHours: sleepHours ? Number(sleepHours.replace(",", ".")) : undefined,
      sleepQuality,
      fatigue,
      soreness,
      wellbeing,
    }),
    [today, sleepHours, sleepQuality, fatigue, soreness, wellbeing],
  );

  const score = useMemo(
    () => computeRecovery(draft, db.trainings),
    [draft, db.trainings],
  );

  const history7 = useMemo(() => {
    const out = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(new Date(), -i);
      const day = iso(d);
      const dayEntries = entries.filter((e) => e.date === day);
      const val = (metric: string) =>
        dayEntries.filter((e) => e.metric === metric).pop()?.value;
      const has = dayEntries.length > 0;
      const e = has
        ? {
            date: day,
            sleepHours:
              val("sleep_duration") != null
                ? Number(val("sleep_duration"))
                : undefined,
            sleepQuality: toScale10to5(val("sleep_quality_subjective")),
            fatigue: toScale10to5(val("energy_level")),
            soreness: toScale10to5(val("muskelkater")),
            wellbeing: toScale10to5(val("mood")),
          }
        : undefined;
      const sc = computeRecovery(
        e,
        db.trainings.filter((t) => t.date <= day),
      );
      out.push({ label: WD[d.getDay()], value: has ? sc.score : 0 });
    }
    return out;
  }, [entries, db.trainings]);

  async function save() {
    const payload: Record<string, any[]> = {
      sleep: [
        {
          metric: "sleep_quality_subjective",
          value: fromScale5to10(sleepQuality),
          unit: "scale_1_10",
        },
      ],
      health: [
        {
          metric: "energy_level",
          value: fromScale5to10(fatigue),
          unit: "scale_1_10",
        },
        {
          metric: "muskelkater",
          value: fromScale5to10(soreness),
          unit: "scale_1_10",
        },
      ],
      mood: [
        {
          metric: "mood",
          value: fromScale5to10(wellbeing),
          unit: "scale_1_10",
        },
      ],
    };
    if (draft.sleepHours !== undefined && Number.isFinite(draft.sleepHours)) {
      payload.sleep.push({
        metric: "sleep_duration",
        value: draft.sleepHours,
        unit: "h",
      });
    }
    try {
      await saveCheckin(today, payload);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      setSaved(true);
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
        () => {},
      );
    }
  }

  const scoreColor =
    score.level === "gut"
      ? colors.success
      : score.level === "ok"
        ? colors.warning
        : colors.danger;

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[
        s.content,
        { paddingTop: insets.top + spacing(4) },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={s.title}>Erholung</Text>
      <Text style={s.dim}>
        Tägliches Check-in. Keine Diagnose – praktische Belastungssteuerung.
        Werte kommen aus denselben Messwerten wie im Check-in.
      </Text>

      <View style={[s.scoreCard, { borderColor: `${scoreColor}44` }]}>
        <Eyebrow>Heutiger Erholungsscore</Eyebrow>
        <Text style={[s.scoreValue, { color: scoreColor }]}>
          {score.score}
          <Text style={s.scoreMax}>/100</Text>
        </Text>
        <ScoreBar value={score.score} color={scoreColor} height={10} />
        <Text style={s.scoreAdvice}>{score.advice}</Text>
      </View>

      <View style={s.sectionHead}>
        <Eyebrow>Check-in ({fmtDate(new Date())})</Eyebrow>
      </View>
      <Card style={s.gap}>
        <View
          style={{
            flexDirection: "row",
            gap: spacing(2),
            alignItems: "center",
          }}
        >
          <Text style={s.fieldLabel}>Schlaf (Std.)</Text>
          <TextInput
            style={s.input}
            value={sleepHours}
            onChangeText={(v) => {
              setSleepHours(v);
              setSaved(false);
            }}
            placeholder="7,5"
            placeholderTextColor={colors.textFaint}
            keyboardType="decimal-pad"
          />
        </View>
        <ScaleRow
          label="Schlafqualität"
          value={sleepQuality}
          onChange={setSleepQuality}
        />
        <ScaleRow
          label="Müdigkeit"
          value={fatigue}
          onChange={setFatigue}
          hint="5 = erschöpft"
        />
        <ScaleRow
          label="Muskelkater"
          value={soreness}
          onChange={setSoreness}
          hint="5 = stark"
        />
        <ScaleRow label="Stimmung" value={wellbeing} onChange={setWellbeing} />
        <Button
          label={saved ? "✓ Gespeichert" : "Check-in speichern"}
          onPress={save}
        />
      </Card>

      <View style={s.sectionHead}>
        <Eyebrow>Erholungsverlauf (7 Tage)</Eyebrow>
      </View>
      <Card>
        <BarChart data={history7} color={colors.sleep} maxOverride={100} />
      </Card>

      {score.level !== "gut" && (
        <Banner
          tone={score.level === "ok" ? "warn" : "danger"}
          title={
            score.level === "ok" ? "Moderat belasten" : "Erholung hat Vorrang"
          }
          text={
            score.hardToday
              ? "Harte Einheit möglich."
              : "Harte Einheit heute verschieben oder durch lockere Einheit ersetzen."
          }
        />
      )}
    </ScrollView>
  );
}

const DOT = 26;

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: {
    paddingHorizontal: spacing(5),
    paddingBottom: spacing(12),
    gap: spacing(3),
  },
  title: { ...typography.display, color: colors.text },
  dim: { color: colors.textDim, fontSize: 13, lineHeight: 19 },
  scoreCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing(5),
    gap: spacing(2.5),
    marginTop: spacing(1),
  },
  scoreValue: { fontSize: 46, fontWeight: "800", letterSpacing: -1 },
  scoreMax: { fontSize: 20, color: colors.textFaint, fontWeight: "600" },
  scoreAdvice: { color: colors.textDim, fontSize: 14, lineHeight: 20 },
  sectionHead: { marginTop: spacing(3), marginBottom: spacing(1) },
  gap: { gap: spacing(4) },
  fieldLabel: {
    color: colors.text,
    fontWeight: "600",
    fontSize: 14,
    width: 110,
  },
  input: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    color: colors.text,
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(2.5),
    fontSize: 15,
  },
  scaleRow: { gap: spacing(1) },
  scaleLabel: { color: colors.text, fontWeight: "600", fontSize: 14 },
  scaleHint: { color: colors.textFaint, fontSize: 12 },
  scaleDots: { flexDirection: "row", gap: spacing(2), marginTop: spacing(1) },
  scaleDot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceAlt,
  },
});
