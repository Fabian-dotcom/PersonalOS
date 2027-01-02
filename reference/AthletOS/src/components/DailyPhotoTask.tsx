import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, radius, space } from "../theme";

/**
 * Tages-Daily-Task „Foto von mir“: zeigt den Status für heute und öffnet
 * die Kamera bzw. den Zeitraffer.
 */
export function DailyPhotoTask({
  done,
  onOpenPhoto,
  onOpenTimeline,
}: {
  done: boolean;
  onOpenPhoto: () => void;
  onOpenTimeline: () => void;
}) {
  return (
    <View style={s.wrap}>
      <View style={s.row}>
        <View style={[s.status, done ? s.statusDone : s.statusOpen]}>
          <Text style={[s.statusText, done && { color: colors.success }]}>
            {done ? "✓ Heute geschafft" : "Heute noch offen"}
          </Text>
        </View>
        <Text style={s.desc}>
          Ein Foto pro Tag – für den Zeitraffer am Jahresende.
        </Text>
      </View>
      <View style={s.row}>
        <Pressable style={[s.btn, s.btnPrimary]} onPress={onOpenPhoto}>
          <Text style={s.btnPrimaryText}>
            {done ? "Foto neu aufnehmen" : "Foto aufnehmen"}
          </Text>
        </Pressable>
        <Pressable style={[s.btn, s.btnGhost]} onPress={onOpenTimeline}>
          <Text style={s.btnGhostText}>Zeitraffer</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: space.sm },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  status: {
    borderRadius: radius.full,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderWidth: 1,
  },
  statusDone: {
    backgroundColor: colors.successSoft,
    borderColor: colors.success,
  },
  statusOpen: {
    backgroundColor: colors.card,
    borderColor: colors.borderStrong,
  },
  statusText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: colors.textDim,
  },
  desc: {
    flex: 1,
    fontSize: 12,
    fontFamily: fonts.regular,
    color: colors.textDim,
  },
  btn: {
    flex: 1,
    height: 46,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  btnPrimary: { backgroundColor: colors.accent },
  btnPrimaryText: {
    color: colors.onAccent,
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  btnGhost: { borderWidth: 1, borderColor: colors.borderStrong },
  btnGhostText: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
});
