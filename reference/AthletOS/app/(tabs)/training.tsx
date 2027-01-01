import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, radius, space } from "../../src/theme";
import { Button } from "../../src/components/ui";
import { addTraining, deleteTraining, useDB } from "@personalos/core";
import { fmtShort, fmtDuration, iso } from "../../src/lib/date";
import { SPORT_META, SportKind, TrainingSession } from "../../src/lib/types";

const KINDS: SportKind[] = ["run", "strength", "rowing", "sprint"];

export default function TrainingScreen() {
  const db = useDB();
  const insets = useSafeAreaInsets();
  const [kindFilter, setKindFilter] = useState<SportKind | "all">("all");
  const [formOpen, setFormOpen] = useState(false);

  const list = useMemo(() => {
    const t = [...db.trainings].sort((a, b) => b.date.localeCompare(a.date));
    return kindFilter === "all" ? t : t.filter((x) => x.kind === kindFilter);
  }, [db.trainings, kindFilter]);

  const byKind = (k: SportKind) => db.trainings.filter((t) => t.kind === k);
  const best5k = byKind("run")
    .map((t) => t.metrics?.["5km"])
    .filter(Boolean) as number[];
  const pb5k = best5k.length ? Math.min(...best5k) : null;
  const totalKm = byKind("run").reduce((s, t) => s + (t.distance ?? 0), 0);
  const rowKm = byKind("rowing").reduce((s, t) => s + (t.distance ?? 0), 0);
  const last = list[0];

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[s.content, { paddingTop: insets.top + space.xl }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={s.head}>
        <View>
          <Text style={s.kicker}>Training</Text>
          <Text style={s.h1}>Einheiten</Text>
        </View>
        <Pressable onPress={() => setFormOpen(true)} style={s.addButton}>
          <Text style={s.addText}>+ Einheit</Text>
        </Pressable>
      </View>

      {last ? (
        <View>
          <Text style={s.heroKicker}>
            {SPORT_META[last.kind].label} · {fmtShort(new Date(last.date))}
          </Text>
          <Text style={s.heroNumber}>
            {last.distance
              ? last.distance.toFixed(2).replace(".", ",")
              : `${last.duration}`}
          </Text>
          <Text style={s.heroUnit}>
            {last.distance ? "Kilometer" : "Minuten"}
          </Text>
        </View>
      ) : (
        <View>
          <Text style={s.heroKicker}>Noch keine Einheit</Text>
          <Text style={s.heroNumber}>0,00</Text>
          <Text style={s.heroUnit}>Kilometer</Text>
        </View>
      )}

      <View style={s.kindRow}>
        {KINDS.map((k) => {
          const on = kindFilter === k;
          const n = byKind(k).length;
          return (
            <Pressable
              key={k}
              style={[s.kindChip, on && s.kindChipOn]}
              onPress={() => setKindFilter(on ? "all" : k)}
            >
              <Text style={[s.kindChipText, on && s.kindChipTextOn]}>
                {SPORT_META[k].label} · {n}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={s.statGrid}>
        <StatCell
          label="5 km"
          value={pb5k ? fmtDuration(pb5k) : "—"}
          sub="Bestzeit"
        />
        <StatCell
          label="Laufen"
          value={`${Math.round(totalKm)}`}
          sub="km gesamt"
        />
        <StatCell
          label="Rudern"
          value={`${Math.round(rowKm)}`}
          sub="km gesamt"
        />
      </View>

      <View>
        <Text style={s.h2}>Historie</Text>
        {list.length === 0 ? (
          <Text style={s.empty}>Trage dein erstes Training ein.</Text>
        ) : (
          list.slice(0, 30).map((t) => <TrainingRow key={t.id} t={t} />)
        )}
      </View>

      <TrainingForm visible={formOpen} onClose={() => setFormOpen(false)} />
    </ScrollView>
  );
}

function StatCell({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <View style={s.statCell}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statSub}>{sub}</Text>
    </View>
  );
}

function TrainingRow({ t }: { t: TrainingSession }) {
  const meta = SPORT_META[t.kind];
  return (
    <Pressable style={s.row} onLongPress={() => deleteTraining(t.id)}>
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle}>
          {meta.label} · {fmtShort(new Date(t.date))}
        </Text>
        <Text style={s.rowSub}>
          {t.duration} Min.
          {t.distance ? ` · ${t.distance} km` : ""}
          {t.rpe ? ` · RPE ${t.rpe}` : ""}
          {t.metrics?.["5km"]
            ? ` · 5 km: ${fmtDuration(t.metrics["5km"])}`
            : ""}
          {t.sets?.length ? ` · ${t.sets.length} Sätze` : ""}
        </Text>
        {t.notes ? <Text style={s.notes}>{t.notes}</Text> : null}
      </View>
      <Text style={s.rowNumber}>
        {t.distance ? `${t.distance}` : `${t.duration}`}
      </Text>
    </Pressable>
  );
}

function TrainingForm({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<SportKind>("run");
  const [duration, setDuration] = useState("60");
  const [distance, setDistance] = useState("");
  const [rpe, setRpe] = useState("6");
  const [km5, setKm5] = useState("");
  const [notes, setNotes] = useState("");

  function save() {
    const metrics: Record<string, number> = {};
    if (km5) metrics["5km"] = Number(km5);
    const parsedDuration = Number(duration.replace(",", ".")) || 60;
    const parsedDistance = distance ? Number(distance.replace(",", ".")) : undefined;
    addTraining({
      kind,
      date: iso(new Date()),
      duration: parsedDuration,
      distance: parsedDistance,
      rpe: rpe ? Number(rpe) : undefined,
      notes: notes.trim() || undefined,
      metrics: Object.keys(metrics).length ? metrics : undefined,
    });
    setDistance("");
    setKm5("");
    setNotes("");
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onClose();
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={s.backdrop} onPress={onClose}>
        <Pressable style={s.sheet} onPress={() => {}}>
          <Text style={s.sheetTitle}>Neue Trainingseinheit</Text>
          <View style={s.kindRow}>
            {KINDS.map((k) => {
              const on = kind === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => setKind(k)}
                  style={[s.kindChip, on && s.kindChipOn]}
                >
                  <Text style={[s.kindChipText, on && s.kindChipTextOn]}>
                    {SPORT_META[k].label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={s.row2}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.fieldLabel}>Dauer (Min)</Text>
              <TextInput
                style={s.input}
                value={duration}
                onChangeText={setDuration}
                placeholder="60"
                placeholderTextColor={colors.textFaint}
                keyboardType="decimal-pad"
              />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.fieldLabel}>Distanz (km)</Text>
              <TextInput
                style={s.input}
                value={distance}
                onChangeText={setDistance}
                placeholder="z. B. 5,2"
                placeholderTextColor={colors.textFaint}
                keyboardType="decimal-pad"
              />
            </View>
          </View>
          <View style={s.row2}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.fieldLabel}>Belastung (RPE 1–10)</Text>
              <TextInput
                style={s.input}
                value={rpe}
                onChangeText={setRpe}
                placeholder="6"
                placeholderTextColor={colors.textFaint}
                keyboardType="number-pad"
              />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.fieldLabel}>5-km-Zeit (Sekunden, optional)</Text>
              <TextInput
                style={s.input}
                value={km5}
                onChangeText={setKm5}
                placeholder="optional"
                placeholderTextColor={colors.textFaint}
                keyboardType="number-pad"
              />
            </View>
          </View>
          <TextInput
            style={s.input}
            value={notes}
            onChangeText={setNotes}
            placeholder="Notizen"
            placeholderTextColor={colors.textFaint}
            multiline
          />
          <Button label="Speichern" onPress={save} />
          <Button label="Abbrechen" variant="ghost" onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: {
    paddingHorizontal: space.xl,
    paddingBottom: space.xxxl,
    gap: space.xxl,
  },
  head: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  kicker: { fontSize: 13, fontFamily: fonts.medium, color: colors.textDim },
  h1: {
    fontSize: 28,
    fontFamily: fonts.bold,
    color: colors.text,
    marginTop: 4,
  },
  addButton: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  addText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 13 },
  heroKicker: { fontSize: 13, fontFamily: fonts.medium, color: colors.textDim },
  heroNumber: {
    fontFamily: fonts.num,
    fontSize: 88,
    lineHeight: 92,
    color: colors.text,
  },
  heroUnit: { fontSize: 13, fontFamily: fonts.regular, color: colors.textDim },
  kindRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  kindChip: {
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  kindChipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  kindChipText: {
    fontSize: 12,
    fontFamily: fonts.semibold,
    color: colors.textDim,
  },
  kindChipTextOn: { color: colors.onAccent },
  statGrid: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.lg,
  },
  statCell: { flex: 1 },
  statLabel: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDim },
  statValue: {
    fontFamily: fonts.num,
    fontSize: 32,
    lineHeight: 36,
    color: colors.text,
  },
  statSub: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDim },
  h2: {
    fontSize: 16,
    fontFamily: fonts.semibold,
    color: colors.text,
    marginBottom: space.sm,
  },
  empty: { fontSize: 14, fontFamily: fonts.regular, color: colors.textDim },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    minHeight: 56,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingVertical: space.sm,
  },
  rowTitle: { fontSize: 14, fontFamily: fonts.semibold, color: colors.text },
  rowSub: {
    fontSize: 12,
    fontFamily: fonts.regular,
    color: colors.textDim,
    marginTop: 2,
  },
  notes: {
    fontSize: 12,
    fontFamily: fonts.regular,
    color: colors.textFaint,
    marginTop: 2,
    fontStyle: "italic",
  },
  rowNumber: { fontFamily: fonts.numSemi, fontSize: 22, color: colors.text },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(16,18,22,0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    padding: space.xl,
    paddingBottom: space.xxxl,
    gap: space.md,
  },
  sheetTitle: { fontSize: 22, fontFamily: fonts.bold, color: colors.text },
  fieldLabel: { fontSize: 12, fontFamily: fonts.medium, color: colors.textDim },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    color: colors.text,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: 15,
    fontFamily: fonts.regular,
  },
  row2: { flexDirection: "row", gap: space.sm },
});
