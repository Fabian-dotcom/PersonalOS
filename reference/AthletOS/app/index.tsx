import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Redirect } from "expo-router";
import { loadDB, useDB } from "../src/lib/store";
import { colors } from "../src/theme";

export default function EntryRoute() {
  const db = useDB();
  const [ready, setReady] = useState(false);
  useEffect(() => { loadDB().finally(() => setReady(true)); }, []);
  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={colors.accent} /></View>;
  return <Redirect href={db.settings.onboardingCompleted ? "/(tabs)" : "/onboarding"} />;
}
