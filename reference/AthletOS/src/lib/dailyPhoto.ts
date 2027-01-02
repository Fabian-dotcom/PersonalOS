/**
 * Tagesfoto (Selfie) – dauerhafter Speicher.
 *
 * Ablage:
 *  - App-Dokumentordner: `<Paths.document>/daily-photos/YYYY-MM-DD.jpg`
 *    → bleibt über App-Updates, OTA-Updates und Neustarts erhalten.
 *  - Index: `<Paths.document>/daily-photos/index.json` mit Datum, Pfad, Aufnahmezeit.
 *  - Zusätzlich Kopie in die Galerie (Album "PersonalOS") – best effort.
 *
 * Kein Löschen alter Fotos beim Update. Die Datei liegt außerhalb von Cache/Tmp.
 */
import { Paths, File, Directory } from "expo-file-system";
import * as MediaLibrary from "expo-media-library";

const DIR_NAME = "daily-photos";
const INDEX_NAME = "index.json";
const ALBUM_NAME = "PersonalOS";

export type DailyPhoto = {
  date: string;          // YYYY-MM-DD
  uri: string;           // file:// im App-Dokumentordner
  takenAt: string;       // ISO
  luminance?: number;    // Helligkeit 0..1
  sharpness?: number;    // Schärfe-Score
};

function photosDir(): Directory {
  const dir = new Directory(Paths.document, DIR_NAME);
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

function indexPath(): File {
  return new File(photosDir(), INDEX_NAME);
}

export function photoPathFor(date: string): string {
  const dir = photosDir();
  const file = new File(dir, `${date}.jpg`);
  return file.uri;
}

export function readIndex(): DailyPhoto[] {
  try {
    const f = indexPath();
    if (!f.exists) return [];
    const raw = f.textSync();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeIndex(list: DailyPhoto[]) {
  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
  const f = indexPath();
  if (!f.exists) f.create();
  f.write(JSON.stringify(sorted, null, 2));
}

/** Speichert ein aufgenommenes Foto dauerhaft und trägt es in den Index ein. */
export async function saveDailyPhoto(params: {
  date: string;
  sourceUri: string;
  takenAt?: string;
  luminance?: number;
  sharpness?: number;
}): Promise<DailyPhoto> {
  const dir = photosDir();
  const target = new File(dir, `${params.date}.jpg`);
  const src = new File(params.sourceUri);
  if (target.exists) target.delete();
  src.copy(target);

  const entry: DailyPhoto = {
    date: params.date,
    uri: target.uri,
    takenAt: params.takenAt ?? new Date().toISOString(),
    luminance: params.luminance,
    sharpness: params.sharpness,
  };

  const list = readIndex().filter((p) => p.date !== params.date);
  list.push(entry);
  writeIndex(list);

  // Kopie in die Galerie (Album "PersonalOS") – best effort, Fehler ignorieren.
  await copyToGallery(target.uri, params.date).catch(() => { });

  return entry;
}

async function copyToGallery(uri: string, date: string) {
  try {
    const perm = await MediaLibrary.getPermissionsAsync();
    let granted = perm.granted;
    if (!granted && perm.canAskAgain) {
      const asked = await MediaLibrary.requestPermissionsAsync();
      granted = asked.granted;
    }
    if (!granted) return;
    const asset = await MediaLibrary.createAssetAsync(uri);
    const album = await MediaLibrary.getAlbumAsync(ALBUM_NAME);
    if (album) await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
    else await MediaLibrary.createAlbumAsync(ALBUM_NAME, asset, false);
  } catch {
    /* Galerie optional – App-Ordner ist die sichere Ablage */
  }
}

/** Tagesfoto für ein Datum oder null. */
export function getDailyPhoto(date: string): DailyPhoto | null {
  return readIndex().find((p) => p.date === date) ?? null;
}

/** Alle Tagesfotos aufsteigend nach Datum (für Zeitraffer). */
export function listDailyPhotos(): DailyPhoto[] {
  return readIndex().sort((a, b) => a.date.localeCompare(b.date));
}

/** Funktioniert die Datei noch? (Index kann nach Datenmigration verwaiste Einträge haben) */
export function photoExists(p: DailyPhoto): boolean {
  try {
    return new File(p.uri).exists;
  } catch {
    return false;
  }
}
