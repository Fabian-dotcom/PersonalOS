import React, { useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Updates from "expo-updates";
import { colors, fonts, radius, space } from "../../src/theme";
import { addMeal, addTask, deleteMeal, toggleTask, updateSettings, upsertSleep, useDB } from "@personalos/core";
import { iso, fmtDate } from "../../src/lib/date";
import { CategoryKey } from "../../src/lib/types";
import { APP_VERSION } from "../../src/lib/version";

const SLOTS: {
  key: "breakfast" | "lunch" | "dinner" | "snack";
  label: string;
}[] = [
  { key: "breakfast", label: "Frühstück" },
  { key: "lunch", label: "Mittag" },
  { key: "dinner", label: "Abend" },
  { key: "snack", label: "Snacks" },
];

export default function ProfileScreen() {
  const db = useDB();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const set = db.settings;
  const today = iso(new Date());
  const [sleepOpen, setSleepOpen] = useState(false);
  const [mealOpen, setMealOpen] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  const todayMeals = db.meals.filter((m) => m.date === today);
  const lastSleep = [...db.sleep].sort((a, b) => b.date.localeCompare(a.date))[0];

  async function checkUpdate() {
    if (!Updates.isEnabled) {
      setUpdateMsg("Updates sind in dieser Installation nicht aktiv.");
      return;
    }
    try {
      setUpdateMsg("Suche nach Update …");
      const result = await Updates.checkForUpdateAsync();
      if (!result.isAvailable) {
        setUpdateMsg("Du bist auf dem neuesten Stand.");
        return;
      }
      await Updates.fetchUpdateAsync();
      setUpdateMsg("Update geladen – App wird neu gestartet.");
      await Updates.reloadAsync();
    } catch {
      setUpdateMsg("Update-Prüfung gerade nicht möglich.");
    }
  }

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[s.content, { paddingTop: insets.top + space.xl }]}
      showsVerticalScrollIndicator={false}
    >
      <View>
        <Text style={s.kicker}>PersonalOS</Text>
        <Text style={s.h1}>Mehr</Text>
      </View>

      {/* Hauptziel */}
      {set.primaryGoal ? (
        <View style={s.goalCard}>
          <Text style={s.goalLabel}>Dein Hauptziel</Text>
          <Text style={s.goalText}>{set.primaryGoal}</Text>
        </View>
      ) : null}

      {/* Verknüpfungen */}
      <View style={s.linkList}>
        <LinkRow label="Strava-Archiv importieren" sub="Historische Aktivitäten aus einer CSV-Datei" onPress={() => router.push("/import")} />
        <LinkRow label="Wochenreview" sub="Woche kurz auswerten und planen" onPress={() => router.push("/review?frequency=weekly")} />
        <LinkRow label="Monatsreview" sub="Entwicklungen und Ziele reflektieren" onPress={() => router.push("/review?frequency=monthly")} />
        <LinkRow label="Quartalsreview" sub="Größere Veränderungen und Prioritäten prüfen" onPress={() => router.push("/review?frequency=quarterly")} />
        <LinkRow label="Kalender" sub="Termine & Gerätekalender-Abgleich" onPress={() => router.push("/(tabs)/calendar")} />
        <LinkRow label="Alle Messwerte" sub="300+ manuelle Werte durchsuchen" onPress={() => router.push("/metrics")} />
        <LinkRow label="Heute gespeichert" sub="Vergleich mit gestern & 7 Tage" onPress={() => router.push("/today")} />
        <LinkRow label="Krafttraining-Pläne" sub="Pläne mit Übungen und Gewichten" onPress={() => router.push("/strength")} />
        <LinkRow label="Ernährung" sub="Rezepte & Einkaufsliste" onPress={() => router.push("/nutrition")} />
        <LinkRow label="Stundenplan" sub="Fächer mit Pausen-Regel" onPress={() => router.push("/timetable")} />
        <LinkRow label="Recovery Center" sub="Müdigkeit, Muskelkater, Erholungsscore" onPress={() => router.push("/recovery")} />
        <LinkRow label="AI Coach" sub="Export/Import, Garmin-Daten, Planversionen" onPress={() => router.push("/ai-coach")} />
      </View>

      {/* Schlaf */}
      <View>
        <View style={s.sectionHead}>
          <Text style={s.h2}>Schlaf</Text>
          <Pressable onPress={() => setSleepOpen(true)} hitSlop={8}>
            <Text style={s.link}>Eintragen</Text>
          </Pressable>
        </View>
        <View style={s.statGrid}>
          <StatCell value={set.bedTime} label="Schlafenszeit" />
          <StatCell value={set.wakeTime} label="Aufstehen" />
          <StatCell value={lastSleep?.quality ? `${lastSleep.quality}/5` : "—"} label="Qualität" />
        </View>
        <Text style={s.hint}>Ziel: {set.sleepGoalHours} Stunden.</Text>
      </View>

      {/* Aufgaben */}
      <View>
        <View style={s.sectionHead}>
          <Text style={s.h2}>Aufgaben</Text>
          <Text style={s.dim}>
            {db.tasks.filter((t) => !t.done).length} offen
          </Text>
        </View>
        {db.tasks.length === 0 ? (
          <Text style={s.dim}>Keine Aufgaben.</Text>
        ) : (
          db.tasks
            .filter((t) => !t.done)
            .slice(0, 6)
            .map((t) => (
              <Pressable key={t.id} style={s.taskRow} onPress={() => toggleTask(t.id)}>
         <View style={s.checkbox} />
                <View style={{ flex: 1 }}>
           <Text style={s.itemTitle}>{t.title}</Text>
           {t.due ? <Text style={s.dim}>bis {fmtDate(new Date(t.due))}</Text> : null}
         </View>
              </Pressable>
            ))
        )}
        <NewTaskRow />
      </View>

      {/* Ernährung */}
      <View>
        <View style={s.sectionHead}>
          <Text style={s.h2}>Ernährung heute</Text>
          <Pressable onPress={() => setMealOpen(true)} hitSlop={8}>
            <Text style={s.link}>+ Mahlzeit</Text>
          </Pressable>
        </View>
        {todayMeals.length === 0 ? (
          <Text style={s.dim}>Noch nichts geplant.</Text>
        ) : (
          todayMeals.map((m) => (
            <Pressable key={m.id} style={s.taskRow} onLongPress={() => deleteMeal(m.id)}>
       <View style={{ flex: 1 }}>
         <Text style={s.itemTitle}>{m.title}</Text>
                <Text style={s.dim}>
           {SLOTS.find((x) => x.key === m.slot)?.label}
                  {m.time ? ` · ${m.time}` : ""}
                </Text>
              </View>
            </Pressable>
          ))
        )}
      </View>

      {/* Einstellungen */}
      <View>
        <Text style={s.h2}>Einstellungen</Text>
        <View style={s.settingList}>
          <SettingRow
            label="Trainings-Erinnerungen"
            value={set.notificationsEnabled}
            onChange={(v) => updateSettings({ notificationsEnabled: v })}
          />
          <SettingRow
            label="Mahlzeiten-Erinnerungen"
            value={set.mealReminders}
            onChange={(v) => updateSettings({ mealReminders: v })}
          />
          <GoalRow
            label="Wochenziel Training"
            value={set.weeklyTrainingGoal}
            suffix="Einheiten"
            onChange={(v) => updateSettings({ weeklyTrainingGoal: v })}
          />
          <GoalRow
            label="Wochenziel Projekte"
            value={set.weeklyProjectGoalHours}
            suffix="Std."
            onChange={(v) => updateSettings({ weeklyProjectGoalHours: v })}
          />
        </View>
      </View>

      {/* Update */}
      <View>
        <Text style={s.h2}>Update</Text>
        <Pressable style={s.updateBtn} onPress={checkUpdate}>
          <Text style={s.updateBtnText}>Nach Update suchen</Text>
        </Pressable>
        {updateMsg ? <Text style={s.hint}>{updateMsg}</Text> : null}
        <Text style={s.version}>{APP_VERSION.label}</Text>
      </View>

      <SleepForm visible={sleepOpen} onClose={() => setSleepOpen(false)} />
      <MealForm visible={mealOpen} onClose={() => setMealOpen(false)} />
    </ScrollView>
  );
}

function LinkRow({ label, sub, onPress }: { label: string; sub: string; onPress: () => void }) {
  return (
    <Pressable style={s.linkRow} onPress={onPress}>
      <View style={{ flex: 1 }}>
        <Text style={s.itemTitle}>{label}</Text>
        <Text style={s.dim}>{sub}</Text>
      </View>
      <Text style={s.chevron}>›</Text>
    </Pressable>
  );
}

function StatCell({ value, label }: { value: string; label: string }) {
  return (
    <View style={s.statCell}>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

function SettingRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={s.settingRow}>
      <Text style={s.itemTitle}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.accent, false: colors.borderStrong }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

function GoalRow({
  label,
  value,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  suffix: string;
  onChange: (v: number) => void;
}) {
  return (
    <View style={s.settingRow}>
      <Text style={s.itemTitle}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <Pressable onPress={() => onChange(Math.max(0, value - 1))} style={s.stepper}>
          <Text style={s.stepperText}>−</Text>
        </Pressable>
        <Text style={s.goalValue}>
          {value} {suffix}
        </Text>
        <Pressable onPress={() => onChange(value + 1)} style={s.stepper}>
          <Text style={s.stepperText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

function NewTaskRow() {
  const [title, setTitle] = useState("");
  return (
    <View style={s.newTaskRow}>
      <TextInput
        style={s.input}
        value={title}
        onChangeText={setTitle}
        placeholder="Neue Aufgabe …"
        placeholderTextColor={colors.textFaint}
      />
      <Pressable
        style={s.addBtn}
        onPress={() => {
          if (!title.trim()) return;
          addTask({
            title: title.trim(),
            category: "other" as CategoryKey,
            priority: "normal",
            done: false,
          });
          setTitle("");
        }}
      >
        <Text style={s.addBtnText}>+</Text>
      </Pressable>
    </View>
  );
}

function SleepForm({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [bed, setBed] = useState("23:00");
  const [wake, setWake] = useState("07:00");
  const [quality, setQuality] = useState(3);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.modalBackdrop} onPress={onClose}>
        <Pressable style={s.modalSheet} onPress={() => {}}>
          <Text style={s.modalTitle}>Schlaf heute eintragen</Text>
          <View style={s.row2}>
            <TextInput
              style={[s.input, { flex: 1 }]}
              value={bed}
              onChangeText={setBed}
              placeholder="Schlafenszeit"
       placeholderTextColor={colors.textFaint}
            />
            <TextInput
              style={[s.input, { flex: 1 }]}
              value={wake}
              onChangeText={setWake}
              placeholder="Aufstehzeit"
              placeholderTextColor={colors.textFaint}
            />
          </View>
          <Text style={s.dim}>Qualität: {quality}/5</Text>
          <View style={s.scaleRow}>
            {[1, 2, 3, 4, 5].map((q) => (
              <Pressable
                key={q}
         onPress={() => setQuality(q)}
                style={[s.scaleBtn, q === quality && s.scaleBtnOn]}
              >
         <Text style={[s.scaleText, q === quality && s.scaleTextOn]}>{q}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            style={s.primaryBtn}
            onPress={() => {
              upsertSleep({ date: iso(new Date()), bedTime: bed, wakeTime: wake, quality });
              onClose();
            }}
          >
            <Text style={s.primaryBtnText}>Speichern</Text>
          </Pressable>
          <Pressable style={s.ghostBtn} onPress={onClose}>
            <Text style={s.ghostBtnText}>Abbrechen</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function MealForm({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [slot, setSlot] = useState<"breakfast" | "lunch" | "dinner" | "snack">("lunch");
  const [title, setTitle] = useState("");
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.modalBackdrop} onPress={onClose}>
        <Pressable style={s.modalSheet} onPress={() => {}}>
          <Text style={s.modalTitle}>Mahlzeit planen</Text>
          <View style={s.catWrap}>
            {SLOTS.map((sl) => {
              const on = slot === sl.key;
              return (
         <Pressable
           key={sl.key}
           onPress={() => setSlot(sl.key)}
           style={[s.catChip, on && s.catChipOn]}
         >
           <Text style={[s.catChipText, on && s.catChipTextOn]}>{sl.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <TextInput
            style={s.input}
            value={title}
            onChangeText={setTitle}
            placeholder="Was gibt's?"
            placeholderTextColor={colors.textFaint}
          />
          <Pressable
            style={s.primaryBtn}
            onPress={() => {
              if (!title.trim()) return;
              addMeal({ date: iso(new Date()), slot, title: title.trim() });
              setTitle("");
              onClose();
            }}
          >
            <Text style={s.primaryBtnText}>Speichern</Text>
          </Pressable>
          <Pressable style={s.ghostBtn} onPress={onClose}>
            <Text style={s.ghostBtnText}>Abbrechen</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.xxl },
  kicker: { fontSize: 13, fontFamily: fonts.medium, color: colors.textDim },
  h1: { fontSize: 28, fontFamily: fonts.bold, color: colors.text, marginTop: 4 },
  h2: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text, marginBottom: space.sm },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: space.sm },
  goalCard: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg },
  goalLabel: { fontSize: 13, fontFamily: fonts.regular, color: colors.textDim },
  goalText: { fontSize: 18, fontFamily: fonts.semibold, color: colors.text, marginTop: space.xs },
  linkList: { borderTopWidth: 1, borderTopColor: colors.border },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  chevron: { fontSize: 22, color: colors.textFaint, fontFamily: fonts.regular },
  link: { color: colors.accent, fontFamily: fonts.semibold, fontSize: 13 },
  hint: { color: colors.textDim, fontSize: 12, fontFamily: fonts.regular, marginTop: space.xs },
  statGrid: { flexDirection: "row", gap: space.md },
  statCell: { flex: 1 },
  statValue: { fontFamily: fonts.num, fontSize: 28, lineHeight: 32, color: colors.text },
  statLabel: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDim },
  itemTitle: { color: colors.text, fontSize: 15, fontFamily: fonts.semibold },
  dim: { color: colors.textDim, fontSize: 13, fontFamily: fonts.regular },
  taskRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingVertical: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
  },
  newTaskRow: { flexDirection: "row", gap: space.sm, marginTop: space.sm },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    color: colors.text,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: 15,
    fontFamily: fonts.regular,
    flex: 1,
  },
  addBtn: {
    width: 48,
    borderRadius: radius.md,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  addBtnText: { color: colors.onAccent, fontSize: 20, fontFamily: fonts.semibold },
  settingList: { borderTopWidth: 1, borderTopColor: colors.border },
  settingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: space.md,
  },
  stepper: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperText: { color: colors.text, fontSize: 16, fontFamily: fonts.semibold },
  goalValue: { color: colors.text, fontFamily: fonts.semibold, minWidth: 74, textAlign: "center", fontSize: 14 },
  updateBtn: {
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  updateBtnText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  version: { color: colors.textFaint, fontSize: 12, textAlign: "center", marginTop: space.lg, fontFamily: fonts.regular },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(16,18,22,0.45)", justifyContent: "flex-end" },
  modalSheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    padding: space.xl,
    paddingBottom: space.xxxl,
    gap: space.md,
  },
  modalTitle: { fontSize: 22, fontFamily: fonts.bold, color: colors.text },
  catWrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  catChip: {
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  catChipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  catChipText: { color: colors.textDim, fontSize: 12, fontFamily: fonts.semibold },
  catChipTextOn: { color: colors.onAccent },
  row2: { flexDirection: "row", gap: space.sm },
  scaleRow: { flexDirection: "row", gap: space.sm },
  scaleBtn: {
    flex: 1,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  scaleBtnOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  scaleText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  scaleTextOn: { color: colors.onAccent },
  primaryBtn: {
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 16 },
  ghostBtn: { height: 48, alignItems: "center", justifyContent: "center" },
  ghostBtnText: { color: colors.textDim, fontFamily: fonts.medium, fontSize: 14 },
});
