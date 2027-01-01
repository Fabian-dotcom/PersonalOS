import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import DateTimePicker from "@expo/ui/community/datetime-picker";
import { colors, fonts, radius, space } from "../theme";

export type MetricInputDefinition = {
  id: string;
  name: string;
  unit: string;
  type: "boolean" | "integer" | "number" | "string";
  input_component?: string;
  options?: string[];
  subfields?: string[];
  allow_custom?: boolean;
  help?: string;
};

export function TimeStepper({ label, value, onChange }: { label?: string; value: string; onChange: (value: string) => void }) {
  const parsed = /^(\d{1,2}):(\d{2})$/.exec(value ?? "");
  const minutes = parsed ? Number(parsed[1]) * 60 + Number(parsed[2]) : 7 * 60;
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const step = (delta: number) => {
    const total = (minutes + delta + 1440) % 1440;
    onChange(`${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`);
  };
  return <View style={s.timeWrap}>{label ? <Text style={s.label}>{label}</Text> : null}<View style={s.timeRow}><Pressable onPress={() => step(-15)} style={s.step}><Text style={s.stepText}>−15</Text></Pressable><Text style={s.time}>{String(hour).padStart(2, "0")}:{String(minute).padStart(2, "0")}</Text><Pressable onPress={() => step(15)} style={s.step}><Text style={s.stepText}>+15</Text></Pressable></View></View>;
}

function DateValue({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  if (Platform.OS === "web") return <View style={s.block}><Text style={s.label}>{label}</Text><TextInput value={value} onChangeText={onChange} placeholder="JJJJ-MM-TT" placeholderTextColor={colors.textFaint} style={s.input} /></View>;
  return <View style={s.block}><Text style={s.label}>{label}</Text><Pressable onPress={() => setOpen(true)} style={s.dateButton}><Text style={s.dateText}>{value || "Datum wählen"}</Text></Pressable>{open ? <DateTimePicker value={toDate(value)} mode="date" display={Platform.OS === "ios" ? "compact" : undefined} presentation="dialog" onDismiss={() => setOpen(false)} onValueChange={(_event, selected) => { onChange(formatDate(selected)); setOpen(false); }} /> : null}</View>;
}

function DateRangeValue({ label, fields, value, onChange }: { label: string; fields: string[]; value: Record<string, unknown>; onChange: (value: unknown) => void }) {
  const [openField, setOpenField] = useState<string | null>(null);
  return <View style={s.block}><Text style={s.label}>{label}</Text>{fields.map((field) => {
    const raw = String(value[field] ?? "");
    return <View key={field} style={s.block}><Text style={s.fieldLabel}>{field}</Text>{Platform.OS === "web" ? <TextInput value={raw} onChangeText={(text) => onChange({ ...value, [field]: text })} placeholder="JJJJ-MM-TT" placeholderTextColor={colors.textFaint} style={s.input} /> : <><Pressable onPress={() => setOpenField(field)} style={s.dateButton}><Text style={s.dateText}>{raw || "Datum wählen"}</Text></Pressable>{openField === field ? <DateTimePicker value={toDate(raw)} mode="date" display={Platform.OS === "ios" ? "compact" : undefined} presentation="dialog" onDismiss={() => setOpenField(null)} onValueChange={(_event, selected) => { onChange({ ...value, [field]: formatDate(selected) }); setOpenField(null); }} /> : null}</>}</View>;
  })}</View>;
}

function toDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date();
}

function formatDate(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export function MetricInput({ metric, value, onChange }: { metric: MetricInputDefinition; value: unknown; onChange: (value: unknown) => void }) {
  return (
    <View style={{ gap: space.xs }}>
      {metric.help ? <Text style={s.help}>{metric.help}</Text> : null}
      <MetricInputBody metric={metric} value={value} onChange={onChange} />
    </View>
  );
}

function MetricInputBody({ metric, value, onChange }: { metric: MetricInputDefinition; value: unknown; onChange: (value: unknown) => void }) {
  const component = metric.input_component ?? defaultComponent(metric);
  const [custom, setCustom] = useState(false);
  const stringValue = typeof value === "string" ? value : value == null ? "" : String(value);
  if (["automatic", "computed"].includes(component)) return <View style={s.readonly}><Text style={s.readonlyText}>{component === "automatic" ? "Wird automatisch erfasst" : "Wird berechnet"}</Text></View>;
  if (component === "time_stepper") return <TimeStepper label={metric.name} value={stringValue} onChange={onChange} />;
  if (component === "boolean_toggle") return <View style={s.block}><Text style={s.label}>{metric.name}</Text><View style={s.row}>{(metric.options?.length ? metric.options : ["Ja", "Nein"]).map((label, index) => {
    const next = index === 0;
    const active = value === next || value === String(next);
    return <Choice key={label} label={label} active={active} onPress={() => onChange(active ? "" : next)} />;
  })}</View></View>;
  if (component === "rating_scale" || component === "structured_rating") {
    const scores = component === "structured_rating" ? metric.subfields ?? ["Bewertung"] : ratingValues(metric.unit);
    if (component === "structured_rating") return <View style={s.block}><Text style={s.label}>{metric.name}</Text>{scores.map((field) => <View key={field} style={s.ratingBlock}><Text style={s.fieldLabel}>{field}</Text><View style={s.row}>{ratingValues("scale_1_10").map((n) => <Choice key={n} label={String(n)} active={(value as Record<string, unknown> | undefined)?.[field] === n} onPress={() => onChange({ ...((value as Record<string, unknown>) ?? {}), [field]: n })} compact />)}</View></View>)}</View>;
    return <View style={s.block}><Text style={s.label}>{metric.name}</Text><View style={s.row}>{scores.map((n) => <Choice key={n} label={String(n)} active={String(value) === String(n)} onPress={() => onChange(String(value) === String(n) ? "" : n)} compact />)}</View><Text style={s.hint}>{scores[0]} = niedrig · {scores[scores.length - 1]} = hoch</Text></View>;
  }
  if (component === "enum_chips") return <View style={s.block}><Text style={s.label}>{metric.name}</Text><View style={s.row}>{(metric.options ?? []).map((option) => <Choice key={option} label={option} active={value === option} onPress={() => onChange(value === option ? "" : option)} />)}{metric.allow_custom ? <Choice label="Eigene Eingabe" active={custom} onPress={() => setCustom((current) => !current)} /> : null}</View>{custom ? <TextInput value={custom && !metric.options?.includes(stringValue) ? stringValue : ""} onChangeText={onChange} placeholder="Eigene Antwort" placeholderTextColor={colors.textFaint} style={s.input} /> : null}</View>;
  if (component === "multi_select") {
    const selected = Array.isArray(value) ? value : [];
    return <View style={s.block}><Text style={s.label}>{metric.name}</Text><View style={s.row}>{(metric.options ?? []).map((option) => <Choice key={option} label={option} active={selected.includes(option)} onPress={() => onChange(selected.includes(option) ? selected.filter((item) => item !== option) : [...selected, option])} />)}</View></View>;
  }
  if (component === "structured_form") return <View style={s.block}><Text style={s.label}>{metric.name}</Text>{(metric.subfields?.length ? metric.subfields : ["Eintrag", "Notiz"]).map((field) => <TextInput key={field} value={String((value as Record<string, unknown> | undefined)?.[field] ?? "")} onChangeText={(text) => onChange({ ...((value as Record<string, unknown>) ?? {}), [field]: text })} placeholder={field} placeholderTextColor={colors.textFaint} style={s.input} />)}</View>;
  if (component === "date_range") return <DateRangeValue label={metric.name} fields={metric.subfields?.length ? metric.subfields : ["Von", "Bis"]} value={(value as Record<string, unknown> | undefined) ?? {}} onChange={onChange} />;
  if (component === "date_picker") return <DateValue label={metric.name} value={stringValue} onChange={onChange} />;
  if (component === "media_picker") return <View style={s.block}><Text style={s.label}>{metric.name}</Text><TextInput value={stringValue} onChangeText={onChange} placeholder="Notiz oder Verweis" placeholderTextColor={colors.textFaint} style={s.input} /></View>;
  if (component === "duration_stepper" || component === "number_stepper") {
    const parsed = Number(stringValue.replace(",", "."));
    const current = Number.isFinite(parsed) ? parsed : 0;
    const step = component === "duration_stepper" ? (metric.unit === "h" ? 0.25 : 5) : 1;
    return <View style={s.block}><Text style={s.label}>{metric.name}</Text><View style={s.inputRow}><Pressable onPress={() => onChange(Math.max(0, Math.round((current - step) * 100) / 100))} style={s.step}><Text style={s.stepText}>−</Text></Pressable><TextInput value={stringValue} onChangeText={onChange} keyboardType="decimal-pad" placeholder={metric.unit} placeholderTextColor={colors.textFaint} style={[s.input, s.inputValue, { textAlign: "center" }]} /><Pressable onPress={() => onChange(Math.round((current + step) * 100) / 100)} style={s.step}><Text style={s.stepText}>+</Text></Pressable>{metric.unit ? <Text style={s.unit}>{metric.unit}</Text> : null}</View></View>;
  }
  const numeric = component === "decimal_input";
  return <View style={s.block}><Text style={s.label}>{metric.name}</Text><View style={s.inputRow}><TextInput value={stringValue} onChangeText={onChange} keyboardType={numeric ? "decimal-pad" : "default"} placeholder={metric.unit === "text" ? "Eintragen" : metric.unit} placeholderTextColor={colors.textFaint} style={[s.input, s.inputValue]} />{metric.unit && metric.unit !== "text" ? <Text style={s.unit}>{metric.unit}</Text> : null}</View></View>;
}

function Choice({ label, active, onPress, compact = false }: { label: string; active: boolean; onPress: () => void; compact?: boolean }) {
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }} style={[s.choice, compact && s.compactChoice, active && s.choiceActive]}><Text style={[s.choiceText, active && s.choiceTextActive]}>{label}</Text></Pressable>;
}

function ratingValues(unit: string) {
  if (unit === "scale_0_3") return [0, 1, 2, 3];
  if (unit === "scale_0_5") return [0, 1, 2, 3, 4, 5];
  if (unit === "scale_1_5") return [1, 2, 3, 4, 5];
  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
}

function defaultComponent(metric: MetricInputDefinition) {
  if (metric.type === "boolean" || metric.unit === "bool") return "boolean_toggle";
  if (metric.unit === "time") return "time_stepper";
  if (metric.unit.startsWith("scale_")) return "rating_scale";
  return metric.type === "string" ? "text_input" : "decimal_input";
}

const s = StyleSheet.create({
  block: { gap: space.sm }, help: { color: colors.textDim, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17 }, label: { color: colors.text, fontFamily: fonts.medium, fontSize: 14 }, fieldLabel: { color: colors.textDim, fontFamily: fonts.regular, fontSize: 12, marginBottom: space.xs }, dateButton: { minHeight: 46, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: space.md, justifyContent: "center" }, dateText: { color: colors.text, fontFamily: fonts.regular, fontSize: 15 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.xs }, choice: { minHeight: 40, paddingHorizontal: space.md, borderRadius: radius.full, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }, compactChoice: { minWidth: 34, paddingHorizontal: space.sm, minHeight: 38 }, choiceActive: { backgroundColor: colors.accent, borderColor: colors.accent }, choiceText: { color: colors.textDim, fontFamily: fonts.medium, fontSize: 13 }, choiceTextActive: { color: colors.onAccent },
  inputRow: { flexDirection: "row", alignItems: "center", gap: space.sm }, input: { minHeight: 46, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: space.md, color: colors.text, fontFamily: fonts.regular, fontSize: 15 }, inputValue: { flex: 1 }, unit: { minWidth: 36, color: colors.textDim, fontFamily: fonts.medium, fontSize: 13 }, hint: { color: colors.textDim, fontSize: 11, fontFamily: fonts.regular },
  timeWrap: { gap: space.sm }, timeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, time: { fontSize: 36, fontFamily: fonts.num, color: colors.text, fontVariant: ["tabular-nums"] }, step: { minHeight: 40, borderRadius: radius.full, backgroundColor: colors.card, paddingHorizontal: space.md, alignItems: "center", justifyContent: "center" }, stepText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 }, ratingBlock: { marginTop: space.sm }, readonly: { borderWidth: 1, borderColor: colors.border, padding: space.md, borderRadius: radius.md }, readonlyText: { color: colors.textDim, fontFamily: fonts.regular, fontSize: 13 },
});
