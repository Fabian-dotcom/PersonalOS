import React from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as Haptics from "expo-haptics";
import { colors, fonts, radius, space } from "../theme";
import {
  formatDuration,
  parseTime,
  sleepMinutes,
  formatTime,
} from "../lib/sleep";

/**
 * Schlaf-Eingabe: Datum + Ins-Bett-Zeit + Aufstehzeit.
 * Die Schlafdauer wird berechnet und ist nicht editierbar.
 * Wird im Check-in UND in „Alle Messwerte“ verwendet, damit es nur eine
 * Eingelogik gibt.
 */
export function SleepInput({
  date,
  bedtime,
  wake,
  onChange,
}: {
  date: string;
  bedtime: string;
  wake: string;
  onChange: (patch: { date?: string; bedtime?: string; wake?: string }) => void;
}) {
  const bed = parseTime(bedtime, [23, 0]);
  const up = parseTime(wake, [7, 0]);
  const minutes = sleepMinutes(bed, up);

  function step(which: "bed" | "wake", part: "h" | "m", delta: number) {
    Haptics.selectionAsync().catch(() => {});
    const src = which === "bed" ? bed : up;
    let h = src[0];
    let m = src[1];
    if (part === "h") h = (h + delta + 24) % 24;
    else {
      const total = (h * 60 + m + delta + 24 * 60) % (24 * 60);
      h = Math.floor(total / 60);
      m = total % 60;
    }
    const value = formatTime([h, m]);
    onChange(which === "bed" ? { bedtime: value } : { wake: value });
  }

  return (
    <View style={s.wrap}>
      <Text style={s.label}>Datum (Aufstehtag)</Text>
      <TextInput
        style={s.input}
        value={date}
        onChangeText={(v) => onChange({ date: v })}
        placeholder="JJJJ-MM-TT"
        placeholderTextColor={colors.textFaint}
      />

      <View style={s.row}>
        <TimeCard
          label="Ins Bett"
          time={bed}
          onStep={(p, d) => step("bed", p, d)}
        />
        <TimeCard
          label="Aufgestanden"
          time={up}
          onStep={(p, d) => step("wake", p, d)}
        />
      </View>

      <View style={s.durationRow}>
        <Text style={s.durationLabel}>Schlafdauer (berechnet)</Text>
        <Text style={s.durationValue}>{formatDuration(minutes)}</Text>
      </View>
      <Text style={s.hint}>
        Geht über Mitternacht: z. B. 01:00 bis 08:30 = 7:30. Die Dauer wird
        automatisch berechnet.
      </Text>
    </View>
  );
}

function TimeCard({
  label,
  time,
  onStep,
}: {
  label: string;
  time: [number, number];
  onStep: (part: "h" | "m", delta: number) => void;
}) {
  return (
    <View
      style={s.card}
      accessible
      accessibilityLabel={`${label} ${formatTime(time)}`}
    >
      <Text style={s.cardLabel}>{label}</Text>
      <View style={s.timeRow}>
        <Stepper
          digits={String(time[0]).padStart(2, "0")}
          hint={`${label} Stunde`}
          onStep={(d) => onStep("h", d)}
        />
        <Text style={s.colon}>:</Text>
        <Stepper
          digits={String(time[1]).padStart(2, "0")}
          hint={`${label} Minute`}
          onStep={(d) => onStep("m", d)}
        />
      </View>
    </View>
  );
}

function Stepper({
  digits,
  hint,
  onStep,
}: {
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
      <Text style={s.stepperValue}>{digits}</Text>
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

const s = StyleSheet.create({
  wrap: { gap: space.sm },
  label: { fontSize: 12, fontFamily: fonts.medium, color: colors.textDim },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontSize: 15,
    fontFamily: fonts.regular,
    color: colors.text,
  },
  row: { flexDirection: "row", gap: space.md },
  card: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space.md,
    alignItems: "center",
    gap: space.xs,
  },
  cardLabel: { fontSize: 13, fontFamily: fonts.regular, color: colors.textDim },
  timeRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
  colon: { fontSize: 28, fontFamily: fonts.bold, color: colors.text },
  stepperCol: { width: 54, alignItems: "stretch", gap: 2 },
  stepperBtn: {
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperArrow: { fontSize: 14, color: colors.text },
  stepperValue: {
    textAlign: "center",
    fontFamily: fonts.num,
    fontSize: 38,
    lineHeight: 42,
    color: colors.text,
  },
  durationRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: space.sm,
  },
  durationLabel: {
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.textDim,
  },
  durationValue: {
    fontFamily: fonts.num,
    fontSize: 44,
    lineHeight: 48,
    color: colors.text,
  },
  hint: {
    fontSize: 12,
    fontFamily: fonts.regular,
    color: colors.textFaint,
    lineHeight: 17,
  },
});
