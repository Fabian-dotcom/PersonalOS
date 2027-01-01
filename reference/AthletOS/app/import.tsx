import React, { useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { File } from "expo-file-system";
import { colors, fonts, radius, space } from "../src/theme";
import { API_BASE, addTraining, pushEntry } from "@personalos/core";
import { parseStravaCsv, type StravaActivity } from "../src/lib/stravaCsv";

/**
 * Strava-Archiv-Import (Datei).
 *
 * Ablauf:
 *  1. Datei wählen (activities.csv aus dem Strava-Datenexport)
 *  2. CSV wird lokal geparst (keine API, kein Abo nötig)
 *  3. "Importieren": zuerst lokal als Trainings + Messwerte speichern,
 *     danach best effort an den Server (/imports/strava, idempotent).
 *     Offline funktioniert der Import trotzdem – die Werte bleiben auf dem Gerät
 *     und werden beim nächsten Sync nachgeschoben.
 */
export default function ImportScreen() {
  const insets = useSafeAreaInsets();
  const [pickedName, setPickedName] = useState<string | null>(null);
  const [activities, setActivities] = useState<StravaActivity[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function pickArchive() {
    setError(null);
    setMessage("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          "text/csv",
          "text/comma-separated-values",
          "application/vnd.ms-excel",
          "*/*",
        ],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const csv = await new File(asset.uri).text();
      const parsed = parseStravaCsv(csv);
      setPickedName(asset.name);
      setActivities(parsed.activities);
      if (parsed.error) {
        setError(parsed.error);
        return;
      }
      setMessage(
        parsed.skipped
          ? `${parsed.activities.length} Aktivitäten erkannt · ${parsed.skipped} Zeilen übersprungen (kein gültiges Datum/Dauer/Typ).`
          : `${parsed.activities.length} Aktivitäten erkannt.`,
      );
      if (!parsed.activities.length) {
        Alert.alert(
          "Keine Aktivitäten erkannt",
          "Wähle die activities.csv aus deinem Strava-Datenexport. Es werden Spalten wie Activity Date, Activity Type und Elapsed Time erwartet.",
        );
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Bitte wähle eine Strava activities.csv aus.",
      );
    }
  }

  async function importActivities() {
    if (!activities.length || busy) return;
    setBusy(true);
    setError(null);
    let imported = 0;
    let duplicates = 0;
    let corrected = 0;

    // 1) LOKAL ZUERST: Trainings + Messwerte speichern (offline-fähig).
    let local = 0;
    for (const a of activities) {
      const date = a.start_time.slice(0, 10);
      try {
        addTraining({
          kind:
            a.activity_type === "Radfahren" ||
            a.activity_type === "Radfahren (virtuell)"
              ? "run"
              : a.activity_type === "Rudern"
                ? "rowing"
                : a.activity_type === "Krafttraining"
                  ? "strength"
                  : "run",
          date,
          duration: Math.round(a.duration),
          distance: a.distance ?? undefined,
          notes: a.name,
        });
        await pushEntry({
          id: `${date}:workout_minutes:strava:${a.external_id}`,
          category: "fitness",
          metric: "workout_minutes",
          value: Math.round(a.duration),
          unit: "min",
          date,
          source: "manual",
        });
        if (a.distance !== null) {
          await pushEntry({
            id: `${date}:run_km:strava:${a.external_id}`,
            category: "fitness",
            metric: "run_km",
            value: a.distance,
            unit: "km",
            date,
            source: "manual",
          });
        }
        local++;
      } catch {
        /* einzelne Zeile fehlgeschlagen → weiter */
      }
    }

    // 2) Server best effort (idempotent; offline bleibt die lokale Kopie).
    let serverOk = true;
    try {
      for (let offset = 0; offset < activities.length; offset += 250) {
        const response = await fetch(`${API_BASE}/imports/strava`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            activities: activities.slice(offset, offset + 250),
          }),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = await response.json();
        imported += result.imported ?? 0;
        duplicates += result.duplicates ?? 0;
        corrected += result.corrected ?? 0;
      }
    } catch {
      serverOk = false;
    }

    setBusy(false);
    Haptics.notificationAsync(
      serverOk
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Warning,
    ).catch(() => {});
    if (serverOk) {
      setMessage(
        `${local} lokal gespeichert · Server: ${imported} neu, ${duplicates} vorhanden${corrected ? `, ${corrected} aktualisiert` : ""}.`,
      );
    } else {
      setMessage(
        `${local} Aktivitäten lokal gespeichert. Server gerade nicht erreichbar – die Daten werden später synchronisiert.`,
      );
    }
    setActivities([]);
    setPickedName(null);
  }

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[s.content, { paddingTop: insets.top + space.xl }]}
    >
      <Text style={s.kicker}>DATENIMPORT</Text>
      <Text style={s.title}>Strava-Archiv</Text>
      <Text style={s.body}>
        Importiere historische Aktivitäten aus der activities.csv deines
        Strava-Datenexports. Es wird keine Strava-API-Verbindung und kein Abo
        benötigt.
      </Text>
      <Pressable onPress={pickArchive} style={s.secondary}>
        <Text style={s.secondaryText}>
          {pickedName ? "Andere CSV auswählen" : "CSV-Datei auswählen"}
        </Text>
      </Pressable>
      {pickedName ? <Text style={s.filename}>{pickedName}</Text> : null}
      {error ? (
        <View style={s.errorBox}>
          <Text style={s.errorText}>{error}</Text>
        </View>
      ) : null}
      {message ? <Text style={s.message}>{message}</Text> : null}
      {activities.length ? (
        <View style={s.preview}>
          <Text style={s.previewTitle}>Vorschau</Text>
          <Text style={s.previewText}>
            {activities.length} Aktivitäten ·{" "}
            {activities[0].start_time.slice(0, 10)} bis{" "}
            {activities[activities.length - 1].start_time.slice(0, 10)}
          </Text>
          <Text style={s.previewText}>
            Deduplizierung über Strava-ID, sonst stabilen Dateiinhalt.
          </Text>
          <Text style={s.previewText}>
            Speichert lokal als Training + Messwerte (Dauer, Distanz) und
            versucht danach den Server-Abgleich.
          </Text>
        </View>
      ) : null}
      {activities.length ? (
        <Pressable
          disabled={busy}
          onPress={importActivities}
          style={[s.primary, busy && s.disabled]}
        >
          <Text style={s.primaryText}>
            {busy
              ? "Importiert …"
              : `${activities.length} Aktivitäten importieren`}
          </Text>
        </Pressable>
      ) : null}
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
  kicker: {
    color: colors.textDim,
    fontFamily: fonts.medium,
    fontSize: 12,
    letterSpacing: 0.6,
  },
  title: { color: colors.text, fontFamily: fonts.bold, fontSize: 30 },
  body: {
    color: colors.textDim,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
  },
  secondary: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    marginTop: space.md,
  },
  secondaryText: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  filename: {
    color: colors.textFaint,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  message: { color: colors.textDim, fontFamily: fonts.medium, fontSize: 13 },
  errorBox: {
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
    padding: space.md,
  },
  errorText: { color: colors.danger, fontFamily: fonts.medium, fontSize: 13 },
  preview: {
    marginTop: space.md,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    paddingVertical: space.lg,
    gap: space.xs,
  },
  previewTitle: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  previewText: {
    color: colors.textDim,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  primary: {
    minHeight: 54,
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    marginTop: space.md,
  },
  primaryText: {
    color: colors.onAccent,
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  disabled: { opacity: 0.65 },
});
