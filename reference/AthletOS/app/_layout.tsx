import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import {
  BarlowCondensed_600SemiBold,
  BarlowCondensed_700Bold,
} from "@expo-google-fonts/barlow-condensed";
import { colors } from "../src/theme";
import { loadDB, registerPersistence, useDB } from "../src/lib/store";
import { syncNotifications } from "../src/lib/notifications";
import {
  initSync,
  registerAppStateFlush,
  initRegistry,
  initImports,
  useEntries,
  registryCheckinSections,
} from "@personalos/core";
import TodayWidget, {
  TodaySmallWidgetDefinition,
} from "../src/widgets/TodayWidget";
import { dayValues, formatHours, formatWater } from "../src/lib/todayStats";
import { iso } from "../src/lib/date";
import { syncGarminHealth } from "../src/lib/garminSync";
import * as Updates from "expo-updates";

/**
 * Root-Layout: Stack über der Tab-Navigation.
 * Lädt Schriften (Inter + Barlow Condensed), startet Offline-first-Sync
 * und hält das Widget nach jedem Speichern aktuell.
 */
export default function RootLayout() {
  const db = useDB();
  const entries = useEntries();
  const [widgetHour, setWidgetHour] = useState(() => new Date().getHours());
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    BarlowCondensed_600SemiBold,
    BarlowCondensed_700Bold,
  });

  useEffect(() => {
    const now = new Date();
    const nextHour = widgetHour < 11 ? 11 : widgetHour < 17 ? 17 : 24;
    const next = new Date(now);
    next.setHours(nextHour, 0, 0, 0);
    if (next <= now) next.setDate(next.getDate() + 1);
    const timer = setTimeout(() => setWidgetHour(new Date().getHours()), Math.max(1000, next.getTime() - now.getTime()));
    return () => clearTimeout(timer);
  }, [widgetHour]);

  useEffect(() => {
    loadDB();
    void (async () => {
      await initSync(); // PersonalOS: erst Cache laden und pullen
      await initImports(); // danach Garmin-Batches und lokale Entries abgleichen
      // Automatische Garmin-Übernahme über Health Connect (höchstens 1×/Stunde).
      await syncGarminHealth().catch(() => {});
    })();
    initRegistry(); // Data Registry: cached, dann Server-Update
    const unregister = registerPersistence(); // lokaler Flush bei Hintergrund
    const unregisterSync = registerAppStateFlush(); // Sync-Flush bei Hintergrund
    return () => {
      unregister();
      unregisterSync();
    };
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      // Schriften sind bereit – nichts weiter zu tun.
    }
  }, [fontsLoaded, fontError]);

  // OTA-Update: still im Hintergrund prüfen und beim nächsten Start aktivieren.
  useEffect(() => {
    if (!Updates.isEnabled) return;
    (async () => {
      try {
        const res = await Updates.checkForUpdateAsync();
        if (res.isAvailable) await Updates.fetchUpdateAsync();
      } catch { /* offline oder kein Kanal */ }
    })();
  }, []);

  useEffect(() => {
    const t = setTimeout(() => syncNotifications(db), 2500);
    return () => clearTimeout(t);
  }, [
    db.events.length,
    db.meals.length,
    db.tasks.length,
    db.settings.bedTime,
    db.settings.notificationsEnabled,
  ]);

  // Widget nach jedem Speichern aktualisieren (Entries oder DB aendern sich).
  useEffect(() => {
    let active = true;
    const date = iso(new Date());
    const today = dayValues(entries, date);
    const now = new Date();
    const hour = now.getHours();
    const phase = hour < 11 ? "MORGEN" : hour < 17 ? "MITTAG" : "ABEND";
    const next = db.events
      .filter((e) => !e.done && new Date(e.start) >= now)
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    const dailyMetrics = registryCheckinSections().flatMap((section) => section.fields.map((field) => field.metric));
    const recorded = new Set(entries.filter((entry) => entry.date === date && entry.source === "manual").map((entry) => entry.metric));
    const dailyDone = dailyMetrics.filter((metric) => recorded.has(metric)).length;
    const dailyTotal = dailyMetrics.length;
    const primary = hour < 11
      ? { label: "Schlaf", value: today.sleep === null ? "?" : formatHours(today.sleep) }
      : hour < 17
        ? { label: "Lernen", value: today.learning === null ? "?" : `${Math.round(today.learning)} m` }
        : { label: "Offen", value: `${Math.max(0, dailyTotal - dailyDone)}` };
    const snapshot = (completed: boolean) => ({
      date: now.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "short" }),
      phase,
      primaryLabel: primary.label,
      primaryValue: primary.value,
      secondaryLabel: hour < 17 ? "Wasser" : "Lernen",
      secondaryValue: hour < 17 ? (today.water === null ? "?" : formatWater(today.water)) : (today.learning === null ? "?" : `${Math.round(today.learning)} m`),
      tertiaryLabel: "N?chster Termin",
      tertiaryValue: next ? `${next.title} ? ${new Date(next.start).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}` : "?",
      progress: completed ? `Check-in erledigt ? ${dailyDone} Werte` : `${dailyDone} / ${dailyTotal} Checks`,
      actionLabel: completed ? "Tag ansehen" : hour < 11 ? "Tag starten" : hour < 17 ? "Schnell erfassen" : "Tag abschlie?en",
      actionUrl: completed ? "personalos://today" : "personalos://checkin",
    });
    AsyncStorage.getItem(`personalos.review.done.daily.${date}`).then((completed) => {
      if (!active) return;
      const state = snapshot(Boolean(completed));
      TodayWidget.updateSnapshot(state);
      TodaySmallWidgetDefinition.updateSnapshot(state);
    }).catch(() => {});
    return () => { active = false; };
  }, [db, entries, widgetHour]);

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="today" options={{ presentation: "card" }} />
        <Stack.Screen name="metrics" options={{ presentation: "card" }} />
        <Stack.Screen name="lifeos" />
        <Stack.Screen name="ai-coach" />
        <Stack.Screen name="recovery" />
        <Stack.Screen name="plan-studio" />
        <Stack.Screen name="strength" />
        <Stack.Screen name="nutrition" />
        <Stack.Screen name="timetable" />
        <Stack.Screen name="daily-photo" />
        <Stack.Screen name="timeline" />
      </Stack>
    </>
  );
}
