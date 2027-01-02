/**
 * Qualitätsprüfung für das Tages-Selfie.
 *
 * Prüft ein aufgenommenes Bild (Base64) auf:
 *  1. Gesichtserkennung (expo-face-detection / ML Kit): genau ein Gesicht?
 *  2. Liegt das Gesicht im Oval? (Bounding-Box-Mitte nahe Bildmitte, Größe passend)
 *  3. Liveness/Schärfe: genug Licht (livenessScore), scharf genug (isSharp/sharpness)
 *
 * Ergebnis enthält konkrete Gründe, damit die UI sagen kann, was fehlt
 * („Mehr Licht“, „Gesicht nicht erkannt“, „Zu unscharf“, „Näher ans Oval“).
 */
import { detectFaces, checkLiveness } from "expo-face-detection";

export type PhotoQuality = {
  ok: boolean;
  faceCount: number;
  isLive: boolean;
  livenessScore: number;   // 0..1
  sharpness: number;       // Score (ML Kit; höher = schärfer)
  reasons: string[];
};

/** Helligkeit grob aus dem Base64 schätzen (Mittelwert der Bytes) – Fallback. */
function roughLuminance(base64: string): number {
  let sum = 0;
  let n = 0;
  const end = Math.min(base64.length, 6000);
  for (let i = 200; i < end; i += 7) {
    sum += base64.charCodeAt(i);
    n++;
  }
  return n ? Math.min(1, Math.max(0, sum / n / 255)) : 0.5;
}

export async function evaluatePhoto(base64: string): Promise<PhotoQuality> {
  const reasons: string[] = [];
  let faceCount = 0;
  let isLive = false;
  let livenessScore = roughLuminance(base64);
  let sharpness = 0;

  try {
    const det = await detectFaces(base64);
    faceCount = det.faceCount;
    if (faceCount === 0) {
      reasons.push("Kein Gesicht erkannt – schau in die Kamera und halte das Gesicht ins Oval.");
    } else if (faceCount > 1) {
      reasons.push("Mehrere Gesichter erkannt – bitte nur du auf dem Foto.");
    } else if (det.faces[0] && det.frameWidth > 0) {
      // Gesicht sollte mittig und ausreichend groß sein (Oval-Regel)
      const f = det.faces[0].box;
      const cx = (f.left + f.right) / 2 / det.frameWidth;
      const cy = (f.top + f.bottom) / 2 / det.frameHeight;
      const w = (f.right - f.left) / det.frameWidth;
      if (Math.abs(cx - 0.5) > 0.2 || Math.abs(cy - 0.5) > 0.22) {
        reasons.push("Gesicht stärker ins Oval ausrichten.");
      }
      if (w < 0.25) reasons.push("Näher an die Kamera – das Gesicht ist zu klein.");
    }
  } catch {
    reasons.push("Gesichtserkennung nicht verfügbar.");
  }

  try {
    const live = await checkLiveness(base64);
    isLive = live.isLive;
    livenessScore = live.livenessScore;
    sharpness = live.sharpness;
    if (!live.faceDetected) {
      if (!reasons.some((r) => r.startsWith("Kein Gesicht"))) reasons.push("Gesicht nicht erkennbar.");
    } else {
      if (!live.isSharp) reasons.push("Zu unscharf – Kamera ruhig halten.");
      if (!live.isLive) {
        if (livenessScore < 0.2) reasons.push("Zu dunkel oder Bild zu flach – mehr Licht.");
        else reasons.push("Bild wirkt nicht wie ein Live-Foto.");
      }
    }
  } catch {
    if (livenessScore < 0.2) reasons.push("Zu dunkel – mehr Licht.");
  }

  // deduplizieren
  const uniqueReasons = [...new Set(reasons)];
  return {
    ok: faceCount === 1 && uniqueReasons.length === 0,
    faceCount,
    isLive,
    livenessScore,
    sharpness,
    reasons: uniqueReasons,
  };
}
