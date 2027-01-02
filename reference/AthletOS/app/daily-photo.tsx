import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { colors, fonts, radius, space } from "../src/theme";
import { iso } from "../src/lib/date";
import { evaluatePhoto, type PhotoQuality } from "../src/lib/photoQuality";
import {
  getDailyPhoto,
  saveDailyPhoto,
  type DailyPhoto,
} from "../src/lib/dailyPhoto";

/**
 * Tägliches Selfie.
 *
 * Ablauf:
 *  1. Frontkamera öffnen, Oval als Ausrichtungs-Hilfe anzeigen.
 *  2. Foto aufnehmen – Prüfung (Gesicht, Licht, Schärfe) läuft über ML Kit.
 *  3. War das Foto nicht OK, wird es verworfen und der Grund angezeigt.
 *  4. Bei OK: dauerhaft speichern (App-Ordner + Galerie-Album „PersonalOS“).
 */
export default function DailyPhotoScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{
    uri: string;
    base64: string;
  } | null>(null);
  const [quality, setQuality] = useState<PhotoQuality | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<DailyPhoto | null>(null);

  const today = iso(new Date());
  const existing = useMemo(() => getDailyPhoto(today), [today]);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission().catch(() => {});
    }
  }, [permission, requestPermission]);

  async function capture() {
    if (busy || !ready || !cameraRef.current) return;
    setBusy(true);
    setMessage(null);
    setQuality(null);
    try {
      const pic = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        base64: true,
      });
      if (!pic?.uri || !pic.base64) {
        setMessage("Aufnahme fehlgeschlagen – bitte erneut versuchen.");
        return;
      }
      const q = await evaluatePhoto(pic.base64);
      setQuality(q);
      setPreview({ uri: pic.uri, base64: pic.base64 });
      if (!q.ok) {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Warning,
        ).catch(() => {});
        setMessage(
          q.reasons.join(" ") ||
            "Foto nicht geeignet – bitte erneut aufnehmen.",
        );
      } else {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => {});
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Kamera-Fehler.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!preview || !quality?.ok || busy) return;
    setBusy(true);
    try {
      const entry = await saveDailyPhoto({
        date: today,
        sourceUri: preview.uri,
        luminance: quality.livenessScore,
        sharpness: quality.sharpness,
      });
      setSaved(entry);
      setPreview(null);
      setQuality(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Speichern fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setPreview(null);
    setQuality(null);
    setMessage(null);
  }

  if (!permission) {
    return (
      <View style={[s.root, { paddingTop: insets.top + space.xl }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[s.root, { paddingTop: insets.top + space.xl }]}>
        <Text style={s.h1}>Kamera</Text>
        <Text style={s.body}>
          Für das Tages-Selfie braucht PersonalOS Zugriff auf die Kamera. Die
          Fotos werden nur auf dem Gerät gespeichert.
        </Text>
        <Pressable style={s.primary} onPress={() => requestPermission()}>
          <Text style={s.primaryText}>Kamera erlauben</Text>
        </Pressable>
        <Pressable style={s.ghost} onPress={() => router.back()}>
          <Text style={s.ghostText}>Zurück</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + space.md }]}>
        <Text style={s.kicker}>TAGESFOTO · {today}</Text>
        <Text style={s.h1}>
          {saved ? "Gespeichert" : preview ? "Prüfung" : "Dein Foto heute"}
        </Text>
      </View>

      {saved ? (
        <View style={s.done}>
          <Image
            source={{ uri: saved.uri }}
            style={s.doneImage}
            resizeMode="cover"
          />
          <Text style={s.doneTitle}>✓ Foto für heute gespeichert</Text>
          <Text style={s.body}>
            Gespeichert auf dem Handy und in der Galerie (Album „PersonalOS“).
            Es wird bei Updates nicht gelöscht.
          </Text>
          <Pressable
            style={s.primary}
            onPress={() => router.replace("/timeline")}
          >
            <Text style={s.primaryText}>Zeitraffer ansehen</Text>
          </Pressable>
          <Pressable style={s.ghost} onPress={() => router.back()}>
            <Text style={s.ghostText}>Fertig</Text>
          </Pressable>
        </View>
      ) : preview ? (
        <View style={s.done}>
          <Image
            source={{ uri: preview.uri }}
            style={s.doneImage}
            resizeMode="cover"
          />
          {quality?.ok ? (
            <Text style={s.doneTitle}>✓ Foto geeignet</Text>
          ) : (
            <Text style={[s.doneTitle, { color: colors.warning }]}>
              Foto nicht geeignet
            </Text>
          )}
          {message ? <Text style={s.errorText}>{message}</Text> : null}
          {quality?.ok ? (
            <Pressable style={s.primary} onPress={save} disabled={busy}>
              <Text style={s.primaryText}>
                {busy ? "Speichert …" : "Foto speichern"}
              </Text>
            </Pressable>
          ) : null}
          <Pressable style={s.ghost} onPress={retry} disabled={busy}>
            <Text style={s.ghostText}>Neu aufnehmen</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="front"
            mirror
            onCameraReady={() => setReady(true)}
          />
          {/* Oval als Ausrichtungs-Hilfe */}
          <View pointerEvents="none" style={s.overlay}>
            <View style={s.oval} />
          </View>
          <View style={[s.footer, { paddingBottom: insets.bottom + space.xl }]}>
            {existing ? (
              <Text style={s.hint}>
                Heute ist bereits ein Foto gespeichert – ein neues ersetzt es.
              </Text>
            ) : (
              <Text style={s.hint}>
                Gesicht ganz ins Oval, genug Licht, Kamera ruhig halten.
              </Text>
            )}
            {message ? <Text style={s.errorText}>{message}</Text> : null}
            <Pressable
              style={[s.shutter, (!ready || busy) && { opacity: 0.5 }]}
              onPress={capture}
              disabled={!ready || busy}
            >
              {busy ? (
                <ActivityIndicator color={colors.onAccent} />
              ) : (
                <View style={s.shutterInner} />
              )}
            </Pressable>
            <Pressable style={s.ghost} onPress={() => router.back()}>
              <Text style={s.ghostText}>Abbrechen</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: space.xl, paddingBottom: space.md, gap: 4 },
  kicker: {
    fontSize: 12,
    fontFamily: fonts.medium,
    color: colors.textDim,
    letterSpacing: 0.4,
  },
  h1: { fontSize: 26, fontFamily: fonts.bold, color: colors.text },
  body: {
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.textDim,
    lineHeight: 21,
    paddingHorizontal: space.xl,
  },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  oval: {
    width: "64%",
    aspectRatio: 0.78,
    borderRadius: 999,
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.9)",
    backgroundColor: "transparent",
  },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    backgroundColor: "rgba(16,18,22,0.45)",
  },
  hint: {
    color: "#FFFFFF",
    fontFamily: fonts.medium,
    fontSize: 13,
    textAlign: "center",
  },
  errorText: {
    color: colors.danger,
    fontFamily: fonts.medium,
    fontSize: 13,
    textAlign: "center",
  },
  shutter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
  },
  shutterInner: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: "#FFFFFF",
  },
  done: { flex: 1, alignItems: "center", padding: space.xl, gap: space.md },
  doneImage: {
    width: "100%",
    height: 360,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
  },
  doneTitle: {
    fontSize: 16,
    fontFamily: fonts.semibold,
    color: colors.success,
  },
  primary: {
    height: 54,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
  },
  primaryText: {
    color: colors.onAccent,
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  ghost: {
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
  },
  ghostText: { color: colors.textDim, fontFamily: fonts.medium, fontSize: 14 },
});
