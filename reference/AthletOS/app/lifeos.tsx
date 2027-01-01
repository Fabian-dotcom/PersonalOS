/**
 * Daily Check-in – REGISTRY-GESTÜTZT (Phase 4).
 *
 * Felder kommen aus der Data Registry (frequency=daily, priority=core,
 * manuell erfassbar) – nicht hardcoded. Automatische Metriken (Garmin,
 * PC-Timer) erscheinen bewusst NICHT als Eingabefeld (G10: keine Doppel-Erfassung).
 *
 * Speichern: 1) Registry-Validierung JEDES Feldes (2. Verteidigungslinie),
 * 2) LOKAL zuerst (G3), 3) Server best effort. Leere Felder werden nicht
 * gespeichert (G6: fehlende Werte sind keine schlechten Werte).
 *
 * Spracheingabe: freier Tagesbericht → Backend-Parsing (POST /voice/parse)
 * → erkannte Werte werden NUR NACH Bestätigung gespeichert. Nicht erkannte
 * Angaben werden nicht erfunden (G6/G7).
 */
import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View, TextInput, Modal, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, radius, typography } from "../src/theme";
import { Button, Pill } from "../src/components/ui";
import { Eyebrow } from "../src/components/saniStyle";
import { useDB } from "../src/lib/store";
import { iso, fromISODatetime } from "../src/lib/date";
import {
  saveCheckin,
  pushEntry,
  useEntries,
  useSyncStatus,
  todayISO,
  parseVoice,
  confirmVoice,
  initRegistry,
  useRegistry,
  validateMetric,
  registryCheckinSections,
  registryAutomaticMetrics,
} from "@personalos/core";

type Section = {
  title: string;
  category: string;
  fields: { metric: string; label: string; kind: string; unit: string }[];
};

function ScaleInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <View style={s.scaleRow}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Button
          key={n}
          label={String(n)}
          variant={String(n) === value ? "primary" : "ghost"}
          onPress={() => onChange(String(n))}
          style={s.scaleBtn}
        />
      ))}
    </View>
  );
}

export default function LifeOSCheckin() {
  const db = useDB();
  const entries = useEntries();
  const sync = useSyncStatus();
  const insets = useSafeAreaInsets();
  const { registry, ready } = useRegistry();

  const [date, setDate] = useState(todayISO());
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  // Spracheingabe
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceText, setVoiceText] = useState("");
  const [voiceParsed, setVoiceParsed] = useState<any[]>([]);
  const [voiceChecked, setVoiceChecked] = useState<Record<number, boolean>>({});
  const [voiceBusy, setVoiceBusy] = useState(false);

  // Registry-Sektionen (reaktiv; leer bis Registry geladen)
  const sections: Section[] = useMemo(() => registryCheckinSections(), [registry]);

  const autoMetrics = useMemo(() => registryAutomaticMetrics(), [registry]);

  const emptyValues = useMemo(() => {
    const v: Record<string, string> = {};
    sections.forEach((sec) => sec.fields.forEach((f) => { v[`${sec.category}.${f.metric}`] = ""; }));
    return v;
  }, [sections]);

  // Bereits erfasste Werte für den Tag vorausfüllen (Server oder Offline-Cache)
  useEffect(() => {
    setValues((v) => {
      const next = { ...emptyValues, ...v };
      entries
        .filter((e: any) => e.date === date)
        .forEach((e: any) => {
          next[`${e.category}.${e.metric}`] = e.value == null ? "" : String(e.value);
        });
      return next;
    });
  }, [entries, date, emptyValues]);

  const save = async () => {
    setBusy(true);
    setErrors([]);
    const payload: Record<string, any[]> = {};
    const validationErrors: string[] = [];
    sections.forEach((sec) => {
      const list: any[] = [];
      sec.fields.forEach((f) => {
        const raw = values[`${sec.category}.${f.metric}`];
        if (raw === undefined || raw === "") return;   // leer → nicht erfassen (G6)
        const check = validateMetric(sec.category, f.metric, "manual", raw, f.unit);
        if (!check.ok) {
          validationErrors.push(`${f.label}: ${check.error}`);
          return;
        }
        list.push({
          category: sec.category, metric: f.metric,
          value: f.unit === "bool" ? raw === "true" : raw,
          unit: f.unit,
        });
      });
      if (list.length) payload[sec.category] = list;
    });
    if (validationErrors.length) {
      setErrors(validationErrors);
      setBusy(false);
      return;
    }
    // 1) LOKAL ZUERST (G3)
    for (const [cat, list] of Object.entries(payload)) {
      for (const e of list) await pushEntry({ ...e, category: cat, date, source: "manual" });
    }
    // 2) Server best effort (Check-in-Dokument mit Reflexionen)
    try { await saveCheckin(date, payload); } catch { /* Queue hat die Werte */ }
    setBusy(false);
    setSaved("Gespeichert ✓");
    setTimeout(() => setSaved(""), 2500);
  };

  const analyzeVoice = async () => {
    setVoiceBusy(true);
    try {
      const parsed = await parseVoice(voiceText);
      // Registry-Validierung auch für Sprachwerte: nicht registrierte
      // Erkennungen werden angezeigt, aber nicht gespeicherbar gemacht
      const valid = parsed.filter((p: any) => validateMetric(p.category, p.metric, p.source ?? "voice").ok);
      setVoiceParsed(valid);
      setVoiceChecked(Object.fromEntries(valid.map((_: any, i: number) => [i, true])));
    } catch {
      setVoiceParsed([]);
    }
    setVoiceBusy(false);
  };

  const confirmParsed = async () => {
    const chosen = voiceParsed.filter((_: any, i: number) => voiceChecked[i]);
    for (const e of chosen) {
      await pushEntry({ ...e, date, source: "voice", confidence: "confirmed" });
    }
    setVoiceOpen(false);
    setVoiceText("");
    setVoiceParsed([]);
    setSaved(`${chosen.length} erkannte Werte übernommen ✓`);
    setTimeout(() => setSaved(""), 2500);
  };

  const todayEvents = db.events.filter((e) => iso(fromISODatetime(e.start)) === date);
  const trainings = db.trainings.filter((t) => t.date === date);
  const finance = entries.filter((e: any) => e.category === "finance" && e.date === date);

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[s.content, { paddingTop: insets.top + spacing(4) }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={s.header}>
        <View>
          <Text style={s.title}>LifeOS Check-in</Text>
          <Text style={s.sub}>Täglich, 2–5 Minuten</Text>
        </View>
        <View style={s.syncState}>
          <Pill label={sync.online ? "Sync aktiv" : "Offline"} color={sync.online ? colors.success : colors.warning} />
          {sync.pending > 0 ? <Pill label={`${sync.pending} offen`} color={colors.warning} dim /> : null}
        </View>
      </View>

      {!ready ? (
        <View style={s.card}><Text style={s.dim}>Registry wird geladen…</Text></View>
      ) : null}

      <View style={s.card}>
        <Eyebrow>Datum</Eyebrow>
        <Text style={s.dateLine}>{date}</Text>
        <Button label="Spracheingabe – Tag erzählen" variant="ghost" onPress={() => setVoiceOpen(true)} />
      </View>

      {sections.map((sec) => (
        <View key={sec.category} style={s.card}>
          <Eyebrow>{sec.title}</Eyebrow>
          {sec.fields.map((f) => {
            const key = `${sec.category}.${f.metric}`;
            const v = values[key] ?? "";
            const set = (nv: string) => setValues((p) => ({ ...p, [key]: nv }));
            return (
              <View key={key} style={s.field}>
                <Text style={s.label}>{f.label}</Text>
                {f.kind === "scale" ? (
                  <ScaleInput value={v} onChange={set} />
                ) : f.kind === "bool" ? (
                  <View style={s.scaleRow}>
                    <Button label="Ja" variant={v === "true" ? "primary" : "ghost"} onPress={() => set("true")} style={s.scaleBtn} />
                    <Button label="Nein" variant={v === "false" ? "primary" : "ghost"} onPress={() => set("false")} style={s.scaleBtn} />
                  </View>
                ) : f.kind === "time" ? (
                  <TextInput
                    style={s.input}
                    placeholder="HH:MM"
                    placeholderTextColor={colors.textFaint}
                    value={v}
                    onChangeText={set}
                  />
                ) : f.kind === "number" ? (
                  <TextInput
                    style={s.input}
                    keyboardType="decimal-pad"
                    placeholder="Wert"
                    placeholderTextColor={colors.textFaint}
                    value={v}
                    onChangeText={set}
                  />
                ) : (
                  <TextInput
                    style={[s.input, { minHeight: 60 }]}
                    multiline
                    placeholder="Notiz"
                    placeholderTextColor={colors.textFaint}
                    value={v}
                    onChangeText={set}
                  />
                )}
              </View>
            );
          })}
        </View>
      ))}

      {/* Automatisch erfasste Metriken (Imports, keine manuelle Eingabe – G10) */}
      {autoMetrics.length > 0 ? (
        <View style={s.card}>
          <Eyebrow>Automatisch erfasst (Imports)</Eyebrow>
          <Text style={s.dim}>
            {autoMetrics.length} Metriken laufen über Datenquellen (Garmin,
            Smartphone, PC-Timer) – hier nichts einzutragen.
          </Text>
        </View>
      ) : null}

      {/* Zusammengeführte Tagesübersicht (alle Module) */}
      <View style={s.card}>
        <Eyebrow>Heute – alle Bereiche</Eyebrow>
        <Text style={s.dim}>
          {todayEvents.length} Termine · {trainings.length} Training(s) ·{" "}
          {finance.length} Finanz-Eintragung(en)
        </Text>
      </View>

      {errors.length > 0 ? (
        <View style={[s.card, { borderColor: colors.danger }]}>
          <Eyebrow>Registry-Validierung</Eyebrow>
          {errors.map((e, i) => <Text key={i} style={s.error}>• {e}</Text>)}
        </View>
      ) : null}

      <Button
        label={busy ? "Speichern…" : "Check-in speichern"}
        variant="primary"
        onPress={save}
      />
      {saved ? <Text style={s.saved}>{saved}</Text> : null}

      {/* Spracheingabe: freier Bericht → Parsing → Bestätigung */}
      <Modal visible={voiceOpen} transparent animationType="slide">
        <Pressable style={s.modalBackdrop} onPress={() => setVoiceOpen(false)}>
          <Pressable style={s.modalSheet} onPress={() => {}}>
            <Text style={s.modalTitle}>Tag erzählen</Text>
            <Text style={s.dim}>
              Erzähl deinen Tag frei. Erkannte Werte werden erst nach deiner
              Bestätigung gespeichert – nichts wird erfunden.
            </Text>
            <TextInput
              style={[s.input, { minHeight: 90 }]}
              multiline
              placeholder="Heute bin ich um halb sieben aufgestanden, war 6 Stunden in der Schule…"
              placeholderTextColor={colors.textFaint}
              value={voiceText}
              onChangeText={setVoiceText}
            />
            {voiceParsed.length > 0 ? (
              <View style={{ gap: spacing(1) }}>
                <Eyebrow>Erkannt – bitte bestätigen</Eyebrow>
                {voiceParsed.map((p: any, i: number) => (
                  <Pressable key={i} style={s.voiceRow} onPress={() => setVoiceChecked((c) => ({ ...c, [i]: !c[i] }))}>
                    <Text style={[s.voiceCheck, voiceChecked[i] && { color: colors.success }]}>
                      {voiceChecked[i] !== false ? "✓" : "○"}
                    </Text>
                    <Text style={s.voiceLabel}>
                      {p.metric}: {String(p.value)} {p.unit}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <Button label={voiceBusy ? "Analysiere…" : "Analysieren"} variant="ghost" onPress={analyzeVoice} />
            {voiceParsed.length > 0 ? (
              <Button label="Bestätigte Werte übernehmen" variant="primary" onPress={confirmParsed} />
            ) : null}
            <Button label="Abbrechen" variant="ghost" onPress={() => setVoiceOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing(5), paddingBottom: spacing(12), gap: spacing(4) },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  title: { ...typography.display, color: colors.text },
  sub: { color: colors.textDim, fontSize: 13, marginTop: spacing(1) },
  syncState: { flexDirection: "row", gap: spacing(2) },
  card: {
    backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1,
    borderColor: colors.border, padding: spacing(5), gap: spacing(2.5),
  },
  dateLine: { color: colors.text, fontSize: 15, fontWeight: "700" },
  field: { gap: spacing(1) },
  label: { color: colors.textDim, fontSize: 13 },
  input: {
    backgroundColor: colors.surfaceAlt, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border,
    padding: spacing(3), color: colors.text, fontSize: 15,
  },
  scaleRow: { flexDirection: "row", gap: spacing(2) },
  scaleBtn: { flex: 1 },
  dim: { color: colors.textDim, fontSize: 13 },
  error: { color: colors.danger, fontSize: 13 },
  saved: { color: colors.success, fontSize: 13, textAlign: "center" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(16,18,22,0.45)", justifyContent: "flex-end" },
  modalSheet: {
    backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
    padding: spacing(6), paddingBottom: spacing(10), gap: spacing(3), borderWidth: 1, borderColor: colors.border,
  },
  modalTitle: { ...typography.title, color: colors.text },
  voiceRow: { flexDirection: "row", alignItems: "center", gap: spacing(2) },
  voiceCheck: { fontSize: 18 },
  voiceLabel: { color: colors.text, fontSize: 14, flex: 1 },
});
