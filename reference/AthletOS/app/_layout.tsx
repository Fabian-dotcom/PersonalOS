import { Stack } from "expo-router";
import { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import { colors } from "../src/theme";
import { loadDB, registerPersistence } from '../src/lib/store';
import { syncNotifications } from "../src/lib/notifications";
import { useDB } from "../src/lib/store";
import { initSync, registerAppStateFlush, initRegistry, initImports } from "@personalos/core";

/**
 * Root-Layout: Ein Stack über der Tab-Navigation.
 * Phase 2: PersonalOS-Sync zusätzlich zum lokalen Store – beide laufen
 * parallel (Offline-first), der Store bleibt bis zur Screen-Migration
 * die UI-Quelle; der Sync hält entries dauerhaft im Server.
 */
export default function RootLayout() {
  const db = useDB();
  useEffect(() => {
    loadDB();
    initSync();                    // PersonalOS: Cache laden, Pull, Dirty-Push
    initImports();                 // Garmin-Import-Batches (offline-tolerant) nachsenden
    initRegistry();                // Data Registry: cached, dann Server-Update
    const unregister = registerPersistence(); // lokaler Flush bei Hintergrund
    const unregisterSync = registerAppStateFlush(); // Sync-Flush bei Hintergrund
    return () => { unregister(); unregisterSync(); };
  }, []);
  useEffect(() => {
    // Verzögert + nur einmal pro Substanziel-Änderung; syncNotifications ist
    // ein no-op, wenn expo-notifications nicht verfügbar ist (Expo Go).
    const t = setTimeout(() => syncNotifications(db), 2500);
    return () => clearTimeout(t);
  }, [db.events.length, db.meals.length, db.tasks.length, db.settings.bedTime, db.settings.notificationsEnabled]);

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="lifeos" />
        <Stack.Screen name="ai-coach" />
        <Stack.Screen name="recovery" />
        <Stack.Screen name="plan-studio" />
        <Stack.Screen name="strength" />
        <Stack.Screen name="nutrition" />
        <Stack.Screen name="timetable" />
        <Stack.Screen name="progress" />
      </Stack>
    </>
  );
}
