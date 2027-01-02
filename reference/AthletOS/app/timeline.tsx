import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, radius, space } from "../src/theme";
import {
  listDailyPhotos,
  photoExists,
  type DailyPhoto,
} from "../src/lib/dailyPhoto";
import { iso } from "../src/lib/date";

/**
 * Gesichts-Zeitraffer: alle Tagesfotos chronologisch.
 *  - „Abspielen“: zeigt die Fotos nacheinander automatisch (Fortschritt des Jahres).
 *  - Liste darunter zum Springen.
 *  - Fehlende Tage werden als Lücke gezeigt (nicht als 0).
 */
export default function TimelineScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const photos = useMemo(() => listDailyPhotos().filter(photoExists), []);
  const [index, setIndex] = useState(Math.max(0, photos.length - 1));
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!playing) {
      if (timer.current) clearInterval(timer.current);
      timer.current = null;
      return;
    }
    timer.current = setInterval(() => {
      setIndex((i) => {
        if (i + 1 >= photos.length) {
          setPlaying(false);
          return i;
        }
        return i + 1;
      });
    }, 320);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [playing, photos.length]);

  const current: DailyPhoto | undefined = photos[index];

  if (!photos.length) {
    return (
      <View style={[s.empty, { paddingTop: insets.top + space.xl }]}>
        <Pressable onPress={() => router.back()}>
          <Text style={s.back}>‹ Zurück</Text>
        </Pressable>
        <Text style={s.h1}>Zeitraffer</Text>
        <Text style={s.body}>
          Noch keine Tagesfotos gespeichert. Mach heute dein erstes Foto im
          Check-in – nach ein paar Tagen siehst du hier die Veränderung.
        </Text>
        <Pressable
          style={s.primary}
          onPress={() => router.replace("/daily-photo")}
        >
          <Text style={s.primaryText}>Foto aufnehmen</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={[s.content, { paddingTop: insets.top + space.xl }]}
      showsVerticalScrollIndicator={false}
    >
      <Pressable onPress={() => router.back()}>
        <Text style={s.back}>‹ Zurück</Text>
      </Pressable>
      <Text style={s.kicker}>
        {photos.length} Tage · {photos[0].date.slice(0, 4)}
      </Text>
      <Text style={s.h1}>Gesicht über Zeit</Text>

      {current ? (
        <View style={s.stageWrap}>
          <Image
            source={{ uri: current.uri }}
            style={s.stage}
            resizeMode="cover"
          />
          <View style={s.stageBar}>
            <Text style={s.stageDate}>{current.date}</Text>
            <Text style={s.stageMeta}>
              {index + 1} / {photos.length}
            </Text>
          </View>
          <View style={s.progressTrack}>
            <View
              style={[
                s.progressFill,
                { width: `${((index + 1) / photos.length) * 100}%` },
              ]}
            />
          </View>
        </View>
      ) : null}

      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Pressable
          style={[s.primary, { flex: 1 }]}
          onPress={() => {
            setIndex(0);
            setPlaying(true);
          }}
        >
          <Text style={s.primaryText}>
            {playing ? "▶ Läuft …" : "▶  Abspielen"}
          </Text>
        </Pressable>
        <Pressable
          style={[s.ghost, { flex: 1 }]}
          onPress={() => {
            setPlaying(false);
            setIndex(0);
          }}
        >
          <Text style={s.ghostText}>⏮ Start</Text>
        </Pressable>
        <Pressable
          style={[s.ghost, { flex: 1 }]}
          onPress={() => {
            setPlaying(false);
            setIndex(photos.length - 1);
          }}
        >
          <Text style={s.ghostText}>Heute ⏭</Text>
        </Pressable>
      </View>

      <Text style={s.h2}>Alle Tage</Text>
      <FlatList
        data={[...photos].reverse()}
        keyExtractor={(p) => p.date}
        numColumns={4}
        scrollEnabled={false}
        columnWrapperStyle={{ gap: space.sm }}
        contentContainerStyle={{ gap: space.sm }}
        renderItem={({ item }) => {
          const i = photos.findIndex((p) => p.date === item.date);
          return (
            <Pressable
              style={[s.thumbWrap, i === index && s.thumbActive]}
              onPress={() => {
                setPlaying(false);
                setIndex(i);
              }}
            >
              <Image
                source={{ uri: item.uri }}
                style={s.thumb}
                resizeMode="cover"
              />
              <Text style={s.thumbDate}>{item.date.slice(5)}</Text>
            </Pressable>
          );
        }}
      />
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
  empty: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: space.xl,
    gap: space.md,
  },
  back: { fontSize: 14, fontFamily: fonts.medium, color: colors.accent },
  kicker: {
    fontSize: 12,
    fontFamily: fonts.medium,
    color: colors.textDim,
    letterSpacing: 0.5,
  },
  h1: { fontSize: 26, fontFamily: fonts.bold, color: colors.text },
  h2: {
    fontSize: 15,
    fontFamily: fonts.semibold,
    color: colors.text,
    marginTop: space.sm,
  },
  body: {
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.textDim,
    lineHeight: 21,
  },
  stageWrap: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    overflow: "hidden",
    gap: 0,
  },
  stage: { width: "100%", height: 380, backgroundColor: colors.card },
  stageBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    padding: space.md,
  },
  stageDate: { fontFamily: fonts.num, fontSize: 28, color: colors.text },
  stageMeta: { fontFamily: fonts.medium, fontSize: 13, color: colors.textDim },
  progressTrack: { height: 4, backgroundColor: colors.border },
  progressFill: { height: 4, backgroundColor: colors.accent },
  primary: {
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: {
    color: colors.onAccent,
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  ghost: {
    height: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  ghostText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  thumbWrap: {
    flex: 1,
    borderRadius: radius.sm,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "transparent",
  },
  thumbActive: { borderColor: colors.accent },
  thumb: { width: "100%", aspectRatio: 1, backgroundColor: colors.card },
  thumbDate: {
    fontSize: 10,
    fontFamily: fonts.regular,
    color: colors.textDim,
    textAlign: "center",
    paddingVertical: 2,
  },
});
