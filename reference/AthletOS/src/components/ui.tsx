/** Basiskomponenten – PersonalOS Design (hell): Karten, Buttons, Pills, Leere-Zustände */
import React from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ViewStyle,
  TextStyle,
} from "react-native";
import * as Haptics from "expo-haptics";
import { colors, radius, space, fonts } from "../theme";

export function Card({
  children,
  style,
  onPress,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  onPress?: () => void;
}) {
  if (onPress) {
    return (
      <TouchableOpacity
        style={[s.card, style]}
        onPress={onPress}
        activeOpacity={0.7}
      >
        {children}
      </TouchableOpacity>
    );
  }
  return <View style={[s.card, style]}>{children}</View>;
}

export function Section({
  title,
  action,
  children,
  style,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View style={style}>
      <View style={s.sectionHead}>
        <Text style={s.sectionTitle}>{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = "primary",
  style,
  small,
}: {
  label: string;
  onPress?: () => void;
  variant?: "primary" | "ghost" | "danger" | "dark";
  style?: ViewStyle;
  small?: boolean;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress?.();
      }}
      style={[
        s.btn,
        variant === "primary" && s.btnPrimary,
        variant === "dark" && s.btnDark,
        variant === "ghost" && s.btnGhost,
        variant === "danger" && s.btnDanger,
        small && s.btnSmall,
        style,
      ]}
    >
      <Text
        style={[
          s.btnText,
          variant === "primary" && s.btnTextOnAccent,
          variant === "dark" && s.btnTextOnAccent,
          variant === "ghost" && s.btnTextGhost,
          variant === "danger" && s.btnTextDanger,
          small && s.btnTextSmall,
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export function Pill({
  label,
  color,
  dim,
}: {
  label: string;
  color: string;
  dim?: boolean;
}) {
  return (
    <View
      style={[
        s.pill,
        { backgroundColor: `${color}14`, borderColor: `${color}33` },
      ]}
    >
      <Text style={[s.pillText, { color: dim ? colors.textDim : color }]}>
        {label}
      </Text>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  subtitle,
}: {
  icon?: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <View style={s.empty}>
      {icon ? <Text style={s.emptyIcon}>{icon}</Text> : null}
      <Text style={s.emptyTitle}>{title}</Text>
      {subtitle ? <Text style={s.emptySubtitle}>{subtitle}</Text> : null}
    </View>
  );
}

export function Stat({
  value,
  label,
  color,
}: {
  value: string;
  label: string;
  color?: string;
}) {
  return (
    <View style={s.statBox}>
      <Text style={[s.statValue, color ? { color } : undefined]}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

/** Große schmale Zahl (Barlow Condensed) – Kern des Designs. */
export function BigNumber({
  children,
  size = 36,
  color = colors.text,
  semi,
  style,
}: {
  children: React.ReactNode;
  size?: number;
  color?: string;
  semi?: boolean;
  style?: TextStyle;
}) {
  return (
    <Text
      style={[
        {
          fontFamily: semi ? fonts.numSemi : fonts.num,
          fontSize: size,
          color,
          lineHeight: Math.round(size * 1.1),
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  sectionHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: space.sm,
  },
  sectionTitle: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.text,
  },
  btn: {
    borderRadius: radius.md,
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.lg,
  },
  btnPrimary: { backgroundColor: colors.accent },
  btnDark: { backgroundColor: colors.ink },
  btnGhost: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  btnDanger: { backgroundColor: colors.dangerSoft },
  btnSmall: { minHeight: 40, paddingHorizontal: space.md },
  btnText: { fontFamily: fonts.semibold, fontSize: 16 },
  btnTextOnAccent: { color: colors.onAccent },
  btnTextGhost: { color: colors.text },
  btnTextDanger: { color: colors.danger },
  btnTextSmall: { fontSize: 14 },
  pill: {
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    alignSelf: "flex-start",
  },
  pillText: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.2 },
  empty: { alignItems: "center", paddingVertical: space.xxxl },
  emptyIcon: { fontSize: 32, marginBottom: space.sm },
  emptyTitle: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.textDim,
  },
  emptySubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textFaint,
    marginTop: space.xs,
    textAlign: "center",
  },
  statBox: { flex: 1, alignItems: "center" },
  statValue: { fontFamily: fonts.num, fontSize: 26, color: colors.text },
  statLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textDim,
    marginTop: 2,
  },
});
