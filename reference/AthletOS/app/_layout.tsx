import { Stack } from "expo-router";
import { useEffect } from "react";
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
} from "@personalos/core";
import TodayWidget, {
  TodaySmallWidgetDefinition,
} from "../src/widgets/TodayWidget";
import { dayValues, formatHours, formatWater } from "../src/lib/todayStats";
import { iso } from "../src/lib/date";

/**
 * Root-Layout: Stack über der Tab-Navigation.
 * Lädt Schriften (Inter + Barlow Condensed), startet Offline-first-Sync
 * und hält das Widget nach jedem Speichern aktuell.
 */
export default function RootLayout() {
  const db = useDB();
  const entries = useEntries();
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    BarlowCondensed_600SemiBold,
    BarlowCondensed_700Bold,
  });

  useEffect(() => {
    loadDB();
    initSync(); // PersonalOS: Cache laden, Pull, Dirty-Push
    initImports(); // Garmin-Import-Batches (offline-tolerant) nachsenden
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

  // Widget nach jedem Speichern aktualisieren (Entries oder DB ändern sich).
  useEffect(() => {
    const today = dayValues(entries, iso(new Date()));
    const now = new Date();
    const next = db.events
      .filter((e) => !e.done && new Date(e.start) >= now)
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    const date = iso(now);
    const total =
      db.events.filter((e) => e.start.slice(0, 10) === date).length +
      db.tasks.filter((t) => t.due === date).length;
    const done =
      db.events.filter((e) => e.start.slice(0, 10) === date && e.done).length +
      db.tasks.filter((t) => t.due === date && t.done).length;
    const snapshot = {
      sleep: today.sleep === null ? "—" : formatHours(today.sleep),
      water: today.water === null ? "—" : formatWater(today.water),
      learning:
        today.learning === null ? "—" : `${Math.round(today.learning)} m`,
      next: next
        ? `${next.title} · ${new Date(next.start).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`
        : "Keine Termine",
      progress: `${done} von ${total}`,
    };
    TodayWidget.updateSnapshot(snapshot);
    TodaySmallWidgetDefinition.updateSnapshot(snapshot);
  }, [db, entries]);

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
      </Stack>
    </>
  );
}
