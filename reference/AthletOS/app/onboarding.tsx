import React, { useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { updateSettings } from "@personalos/core";
import { useDB } from "../src/lib/store";
import { colors, fonts, radius, space } from "../src/theme";

const pad2 = (n: number) => String(n).padStart(2, "0");

function parseTime(
  value: string | undefined,
  fallback: [number, number],
): [number, number] {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value ?? "");
  if (!m) return fallback;
  return [
    Math.min(23, Math.max(0, Number(m[1]))),
    Math.min(59, Math.max(0, Number(m[2]))),
  ];
}

export default function Onboarding() {
  const db = useDB();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(
    db.settings.name === "Athlet" ? "" : db.settings.name,
  );
  const [goal, setGoal] = useState(db.settings.primaryGoal ?? "");
  const [wake, setWake] = useState<[number, number]>(
    parseTime(db.settings.wakeTime, [7, 0]),
  );
  const [sleepGoal, setSleepGoal] = useState(
    Math.min(12, Math.max(4, Math.round(db.settings.sleepGoalHours || 8))),
  );

  function finish() {
    if (!name.trim()) {
      Alert.alert("Name fehlt", "Trage kurz deinen Namen ein.");
      setStep(0);
      return;
    }
    updateSettings({
      name: name.trim(),
      primaryGoal: goal.trim(),
      wakeTime: `${pad2(wake[0])}:${pad2(wake[1])}`,
      sleepGoalHours: sleepGoal,
      onboardingCompleted: true,
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {},
    );
    router.replace("/(tabs)");
  }

  function skip() {
    updateSettings({ onboardingCompleted: true });
    router.replace("/(tabs)");
  }

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[s.page, { paddingTop: insets.top + space.xxxl }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Text style={s.kicker}>PERSONALOS · EINRICHTUNG</Text>
      <Text style={s.title}>
        {step === 0 ? "Wie heißt du?" : "Dein Rhythmus"}
      </Text>
      <Text style={s.sub}>
        {step === 0
          ? "Zwei kurze Schritte. Alles lässt sich später in „Mehr“ ändern."
          : "Diese Angaben schlagen deinen Check-in und das Widget vor."}
      </Text>

      <View style={s.dots}>
        {[0, 1].map((i) => (
          <View key={i} style={[s.dot, i === step && s.dotOn]} />
        ))}
      </View>

      {step === 0 ? (
        <>
          <Text style={s.label}>Wie sollen wir dich nennen?</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Dein Name"
            placeholderTextColor={colors.textFaint}
            style={s.input}
            autoFocus
          />
          <Text style={s.label}>Was ist dein wichtigstes Ziel?</Text>
          <TextInput
            value={goal}
            onChangeText={setGoal}
            placeholder="Zum Beispiel: regelmäßig trainieren"
            placeholderTextColor={colors.textFaint}
            style={s.input}
          />
          <Pressable
            style={s.button}
            onPress={() => {
              if (!name.trim()) {
                Alert.alert("Name fehlt", "Trage kurz deinen Namen ein.");
                return;
              }
              setStep(1);
            }}
          >
            <Text style={s.buttonText}>Weiter</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={s.label}>Wann stehst du meistens auf?</Text>
          <View style={s.timeCard}>
            <View style={s.stepperCol}>
              <Pressable
                style={s.stepperBtn}
                onPress={() => setWake([(wake[0] + 1) % 24, wake[1]])}
              >
                <Text style={s.stepperArrow}>▲</Text>
              </Pressable>
              <Text style={s.stepperValue}>{pad2(wake[0])}</Text>
              <Pressable
                style={s.stepperBtn}
                onPress={() => setWake([(wake[0] + 23) % 24, wake[1]])}
              >
                <Text style={s.stepperArrow}>▼</Text>
              </Pressable>
            </View>
            <Text style={s.colon}>:</Text>
            <View style={s.stepperCol}>
              <Pressable
                style={s.stepperBtn}
                onPress={() => setWake([wake[0], (wake[1] + 15) % 60])}
              >
                <Text style={s.stepperArrow}>▲</Text>
              </Pressable>
              <Text style={s.stepperValue}>{pad2(wake[1])}</Text>
              <Pressable
                style={s.stepperBtn}
                onPress={() => setWake([wake[0], (wake[1] + 45) % 60])}
              >
                <Text style={s.stepperArrow}>▼</Text>
              </Pressable>
            </View>
          </View>

          <Text style={s.label}>Schlafziel</Text>
          <View style={s.scaleRow}>
            {[6, 7, 8, 9, 10].map((h) => {
              const on = sleepGoal === h;
              return (
                <Pressable
                  key={h}
                  onPress={() => setSleepGoal(h)}
                  style={[s.scaleBtn, on && s.scaleBtnOn]}
                >
                  <Text style={[s.scaleText, on && s.scaleTextOn]}>{h} h</Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable style={s.button} onPress={finish}>
            <Text style={s.buttonText}>PersonalOS einrichten</Text>
          </Pressable>
          <Pressable onPress={() => setStep(0)} style={s.backLink}>
            <Text style={s.backText}>‹ Zurück</Text>
          </Pressable>
        </>
      )}

      <Pressable onPress={skip} style={s.skipWrap}>
        <Text style={s.skip}>Später ausfüllen</Text>
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  page: { flexGrow: 1, paddingHorizontal: space.xl, paddingBottom: space.xxxl },
  kicker: {
    color: colors.accent,
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: 1.4,
  },
  title: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 32,
    marginTop: space.sm,
  },
  sub: {
    color: colors.textDim,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    marginTop: space.sm,
  },
  dots: { flexDirection: "row", gap: space.xs, marginTop: space.lg },
  dot: {
    width: 24,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  dotOn: { backgroundColor: colors.accent },
  label: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 14,
    marginTop: space.xl,
    marginBottom: space.sm,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: 16,
    fontFamily: fonts.regular,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    marginTop: space.xxl,
  },
  buttonText: {
    color: colors.onAccent,
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  timeCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  colon: { fontSize: 28, fontFamily: fonts.bold, color: colors.text },
  stepperCol: { width: 64, alignItems: "stretch", gap: 2 },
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
  scaleRow: { flexDirection: "row", gap: space.sm },
  scaleBtn: {
    flex: 1,
    height: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  scaleBtnOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  scaleText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  scaleTextOn: { color: colors.onAccent },
  backLink: { alignItems: "center", paddingVertical: space.md },
  backText: { color: colors.textDim, fontFamily: fonts.medium, fontSize: 14 },
  skipWrap: { alignItems: "center", paddingVertical: space.lg },
  skip: { color: colors.textDim, fontFamily: fonts.regular, fontSize: 14 },
});
