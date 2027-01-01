import React, { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { colors, fonts, radius, space } from "../src/theme";
import { API_BASE } from "../modules/core/api";

type Activity = { external_id: string; start_time: string; activity_type: string; duration: number; distance: number | null; payload_hash: string };

export default function ImportScreen() {
  const insets = useSafeAreaInsets();
  const [pickedName, setPickedName] = useState<string | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function pickArchive() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["text/csv", "text/comma-separated-values", "application/vnd.ms-excel", "*/*"],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const csv = await new File(asset.uri).text();
      const parsed = parseStravaCsv(csv);
      setPickedName(asset.name);
      setActivities(parsed.activities);
      setMessage(parsed.skipped ? `${parsed.activities.length} Aktivitäten erkannt · ${parsed.skipped} Zeilen ohne verwertbare Aktivität übersprungen.` : `${parsed.activities.length} Aktivitäten erkannt.`);
      if (!parsed.activities.length) Alert.alert("Keine Aktivitäten erkannt", "Wähle die activities.csv aus deinem Strava-Datenexport aus.");
    } catch (error) {
      Alert.alert("Datei konnte nicht gelesen werden", error instanceof Error ? error.message : "Bitte wähle eine Strava activities.csv aus.");
    }
  }

  async function importActivities() {
    if (!activities.length || busy) return;
    setBusy(true);
    let imported = 0;
    let duplicates = 0;
    let corrected = 0;
    try {
      for (let offset = 0; offset < activities.length; offset += 250) {
        const response = await fetch(`${API_BASE}/imports/strava`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ activities: activities.slice(offset, offset + 250) }),
        });
        if (!response.ok) throw new Error(`Import fehlgeschlagen (HTTP ${response.status}).`);
        const result = await response.json();
        imported += result.imported ?? 0;
        duplicates += result.duplicates ?? 0;
        corrected += result.corrected ?? 0;
      }
      setMessage(`${imported} neu · ${duplicates} bereits vorhanden${corrected ? ` · ${corrected} aktualisiert` : ""}.`);
      setActivities([]);
      setPickedName(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Import fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.");
    } finally {
      setBusy(false);
    }
  }

  return <ScrollView style={s.root} contentContainerStyle={[s.content, { paddingTop: insets.top + space.xl }]}>
    <Text style={s.kicker}>DATENIMPORT</Text>
    <Text style={s.title}>Strava-Archiv</Text>
    <Text style={s.body}>Importiere historische Aktivitäten aus der activities.csv deines Strava-Datenexports. Es wird keine Strava-API-Verbindung benötigt.</Text>
    <Pressable onPress={pickArchive} style={s.secondary}><Text style={s.secondaryText}>{pickedName ? "Andere CSV auswählen" : "CSV-Datei auswählen"}</Text></Pressable>
    {pickedName ? <Text style={s.filename}>{pickedName}</Text> : null}
    {message ? <Text style={s.message}>{message}</Text> : null}
    {activities.length ? <View style={s.preview}><Text style={s.previewTitle}>Vorschau</Text><Text style={s.previewText}>{activities.length} Aktivitäten · {activities[0].start_time.slice(0, 10)} bis {activities[activities.length - 1].start_time.slice(0, 10)}</Text><Text style={s.previewText}>Deduplizierung über Strava-ID, sonst stabilen Dateiinhalt.</Text></View> : null}
    {activities.length ? <Pressable disabled={busy} onPress={importActivities} style={[s.primary, busy && s.disabled]}><Text style={s.primaryText}>{busy ? "Importiert …" : `${activities.length} Aktivitäten importieren`}</Text></Pressable> : null}
  </ScrollView>;
}

function parseStravaCsv(csv: string) {
  const rows = parseRows(csv.replace(/^\uFEFF/, ""));
  if (rows.length < 2) return { activities: [], skipped: 0 };
  const headers = rows[0].map((value) => value.trim().toLowerCase());
  const find = (...names: string[]) => names.map((name) => headers.indexOf(name)).find((index) => index !== undefined && index >= 0) ?? -1;
  const dateColumn = find("activity date", "start date", "start time");
  const typeColumn = find("activity type", "sport type", "type");
  const durationColumn = find("elapsed time", "moving time", "duration");
  const distanceColumn = find("distance");
  const idColumn = find("activity id", "activity_id", "id");
  const nameColumn = find("activity name", "name", "title");
  if ([dateColumn, typeColumn, durationColumn].some((column) => column < 0)) throw new Error("Die Datei braucht die Strava-Spalten Activity Date, Activity Type und Elapsed Time.");

  const activities: Activity[] = [];
  let skipped = 0;
  rows.slice(1).forEach((row, index) => {
    const rawDate = row[dateColumn] ?? "";
    const date = new Date(rawDate);
    const activityType = (row[typeColumn] ?? "").trim();
    const duration = parseDuration(row[durationColumn] ?? "");
    const distance = distanceColumn >= 0 ? parseNumber(row[distanceColumn] ?? "") : null;
    if (!rawDate || Number.isNaN(date.getTime()) || !activityType || duration === null || duration <= 0) { skipped++; return; }
    const startTime = localIso(date);
    const title = nameColumn >= 0 ? (row[nameColumn] ?? "").trim() : "";
    const content = `${startTime}|${activityType}|${title}|${duration}|${distance ?? ""}|${index}`;
    const externalId = idColumn >= 0 && (row[idColumn] ?? "").trim() ? `strava:${row[idColumn].trim()}` : `strava:${hash(content)}`;
    activities.push({ external_id: externalId, start_time: startTime, activity_type: activityType, duration, distance, payload_hash: hash(content) });
  });
  return { activities, skipped };
}

function parseDuration(raw: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^\d+(?::\d{1,2}){1,2}$/.test(value)) {
    const parts = value.split(":").map(Number);
    const seconds = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
    return Math.round((seconds / 60) * 100) / 100;
  }
  const number = parseNumber(value);
  return number === null ? null : Math.round((number / 60) * 100) / 100;
}

function parseNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s/g, "").replace(/,/g, ".").replace(/[^\d.-]/g, "");
  if (!cleaned) return null;
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : null;
}

function localIso(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const hours = Math.floor(Math.abs(offset) / 60);
  const minutes = Math.abs(offset) % 60;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${pad(hours)}:${pad(minutes)}`;
}

function hash(value: string) {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i), 16777619);
  return `fnv1a-${(result >>> 0).toString(16).padStart(8, "0")}`;
}

function parseRows(text: string) {
  const delimiter = (text.slice(0, text.indexOf("\n") < 0 ? text.length : text.indexOf("\n")).match(/;/g)?.length ?? 0) > (text.slice(0, text.indexOf("\n") < 0 ? text.length : text.indexOf("\n")).match(/,/g)?.length ?? 0) ? ";" : ",";
  const result: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell.replace(/\r$/, "")); result.push(row); row = []; cell = ""; }
    else cell += char;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, "")); result.push(row); }
  return result;
}

const s = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.bg }, content: { paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.md }, kicker: { color: colors.textDim, fontFamily: fonts.medium, fontSize: 12, letterSpacing: 0.6 }, title: { color: colors.text, fontFamily: fonts.bold, fontSize: 30 }, body: { color: colors.textDim, fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 }, secondary: { minHeight: 52, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, alignItems: "center", justifyContent: "center", marginTop: space.md }, secondaryText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 }, filename: { color: colors.textFaint, fontFamily: fonts.regular, fontSize: 12 }, message: { color: colors.textDim, fontFamily: fonts.medium, fontSize: 13 }, preview: { marginTop: space.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, paddingVertical: space.lg, gap: space.xs }, previewTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 }, previewText: { color: colors.textDim, fontFamily: fonts.regular, fontSize: 13 }, primary: { minHeight: 54, backgroundColor: colors.accent, borderRadius: radius.md, alignItems: "center", justifyContent: "center", marginTop: space.md }, primaryText: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 15 }, disabled: { opacity: 0.65 } });
