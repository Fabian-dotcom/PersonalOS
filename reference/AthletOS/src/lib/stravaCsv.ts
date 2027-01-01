/**
 * Strava-Archiv-Import: Parser für `activities.csv` aus dem Strava-Datenexport.
 *
 * Robust gegen die üblichen Eigenheiten:
 *  - Delimiter , oder ; (automatisch erkannt, gequotete Felder beachtet)
 *  - BOM, CRLF
 *  - Spaltennamen auf Englisch/Deutsch, mit/ohne Groß-/Kleinschreibung
 *  - Datumsformate "Jan 1, 2027, 7:15:00 AM", ISO, "01.01.2027 07:15", Strava-Export "2027-01-01T07:15:00Z"
 *  - Dauer als "1:02:03" / "12:34" / Sekunden-Zahl
 *  - Distanz in km oder m (Einheit erkannt: Spalte "Distance" in km, "Distance (m)" in m)
 *  - Aktivitätstyp normalisiert (Run/Radfahren/… + Rohwert erhalten)
 *
 * Kein Netzwerk nötig – der Import läuft als Datei-Import.
 */
export type StravaActivity = {
  external_id: string;
  start_time: string;
  activity_type: string;
  duration: number;            // Minuten
  distance: number | null;     // km
  payload_hash: string;
  name?: string;
};

export type StravaParseResult = {
  activities: StravaActivity[];
  skipped: number;
  headers: string[];
  error?: string;
};

function parseRows(text: string): string[][] {
  const firstLine = text.slice(0, text.indexOf("\n") < 0 ? text.length : text.indexOf("\n"));
  const delimiter =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const result: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell.replace(/\r$/, ""));
      result.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell || row.length) {
    row.push(cell.replace(/\r$/, ""));
    result.push(row);
  }
  return result;
}

const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, " ");

function findColumn(headers: string[], ...names: string[]): number {
  for (const name of names) {
    const idx = headers.indexOf(norm(name));
    if (idx >= 0) return idx;
  }
  // Fallback: Spalte enthält den Namen
  for (const name of names) {
    const idx = headers.findIndex((h) => h.includes(norm(name)));
    if (idx >= 0) return idx;
  }
  return -1;
}

function parseNumber(raw: string): number | null {
  if (!raw) return null;
  // Tausenderpunkte entfernen, Dezimalkomma → Punkt
  let s = raw.trim().replace(/[^\d.,-]/g, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Dauer → Minuten. "1:02:03" (h:m:s), "12:34" (m:s), oder Sekunden/Minuten als Zahl. */
function parseDuration(raw: string, unitHint?: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^\d+(?:[:.,]\d{1,2}){1,2}$/.test(value)) {
    const parts = value.split(/[:.,]/).map(Number);
    const seconds =
      parts.length === 3
        ? parts[0] * 3600 + parts[1] * 60 + parts[2]
        : parts[0] * 60 + parts[1];
    return Math.round((seconds / 60) * 100) / 100;
  }
  const n = parseNumber(value);
  if (n === null) return null;
  // Strava-Export: "Elapsed Time" ist i. d. R. in Sekunden.
  if (unitHint && /(^|\b)(s|sec|seconds?)\b/.test(unitHint)) return Math.round((n / 60) * 100) / 100;
  // Ohne Einheit: Sekunden (Strava-Standard). Bei sehr kleinen Zahlen (<1440) als Minuten? -> Sekunden.
  return Math.round((n / 60) * 100) / 100;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  "jan.": 1, "feb.": 2, "mär.": 3, "mär": 3, "apr.": 4, "mai": 5, "jun.": 6,
  "jul.": 7, "aug.": 8, "sep.": 9, "sept": 9, "okt": 10, "nov.": 11, "dez": 12, "dez.": 12,
  januar: 1, februar: 2, märz: 3, april: 4, mai_: 5, juni: 6, juli: 7, august: 8,
  september: 9, oktober: 10, november: 11, dezember: 12,
};

/** Datum (mehrere Formate) → Date | null. */
function parseDate(raw: string): Date | null {
  const v = raw.trim();
  if (!v) return null;
  // ISO
  let d = new Date(v);
  if (!Number.isNaN(d.getTime())) return d;
  // "Jan 1, 2027, 7:15:00 AM" / "Jan 1, 2027 07:15"
  const m = v.match(/^([A-Za-zÀ-ÿ.]+)\.?\s+(\d{1,2}),?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?/i);
  if (m) {
    const mon = MONTHS[m[1].toLowerCase()];
    if (mon) {
      let h = m[4] ? Number(m[4]) : 0;
      const mi = m[5] ? Number(m[5]) : 0;
      const s = m[6] ? Number(m[6]) : 0;
      const ampm = m[7]?.toUpperCase();
      if (ampm === "PM" && h < 12) h += 12;
      if (ampm === "AM" && h === 12) h = 0;
      return new Date(Number(m[3]), mon - 1, Number(m[2]), h, mi, s);
    }
  }
  // "01.01.2027 07:15"
  const de = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (de) {
    return new Date(Number(de[3]), Number(de[2]) - 1, Number(de[1]), Number(de[4] ?? 0), Number(de[5] ?? 0), Number(de[6] ?? 0));
  }
  return null;
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function localIso(date: Date) {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const hours = Math.floor(Math.abs(offset) / 60);
  const minutes = Math.abs(offset) % 60;
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}${sign}${pad2(hours)}:${pad2(minutes)}`;
}

function hash(value: string) {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i), 16777619);
  return `fnv1a-${(result >>> 0).toString(16).padStart(8, "0")}`;
}

/** Aktivitätstyp: Strava-Export hat z. B. "Run", "Ride", "Hike", oder deutsche Varianten. */
export function normalizeActivityType(raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  const map: Record<string, string> = {
    run: "Laufen", ride: "Radfahren", "virtual ride": "Radfahren (virtuell)",
    walk: "Gehen", hike: "Wandern", swim: "Schwimmen", rowing: "Rudern",
    workout: "Krafttraining", "weight training": "Krafttraining",
    "trail run": "Trail-Laufen", "ebike ride": "E-Bike", backcountryski: "Ski",
    nordicski: "Langlauf", alPineski: "Ski",
  };
  return map[v.toLowerCase()] ?? v;
}

export function parseStravaCsv(csv: string): StravaParseResult {
  const text = csv.replace(/^\uFEFF/, "");
  const rows = parseRows(text);
  if (rows.length < 2) return { activities: [], skipped: 0, headers: [], error: "Die Datei enthält keine Datenzeilen." };

  const headers = rows[0].map((h) => h.trim());
  const lower = headers.map((h) => norm(h));

  const dateColumn = findColumn(lower, "activity date", "start time", "start date", "start", "datum", "datum (utc)");
  const typeColumn = findColumn(lower, "activity type", "sport type", "type", "sport", "aktivitätstyp");
  const durationColumn = findColumn(lower, "elapsed time", "moving time", "duration", "dauer", "gesamtdauer", "elapsed time (s)");
  const durationUnitHint = durationColumn >= 0 ? lower[durationColumn] : "";
  const distanceColumn = findColumn(lower, "distance", "distanz", "distanz (km)", "distance (km)", "distance (m)");
  const distanceUnitHint = distanceColumn >= 0 ? lower[distanceColumn] : "";
  const idColumn = findColumn(lower, "activity id", "activity_id", "id", "activity name", "aktivitäts-id");
  const nameColumn = findColumn(lower, "activity name", "name", "title", "titel");

  if (dateColumn < 0 || typeColumn < 0 || durationColumn < 0) {
    return {
      activities: [],
      skipped: 0,
      headers,
      error: "Die CSV braucht Strava-Spalten wie 'Activity Date', 'Activity Type' und 'Elapsed Time'.",
    };
  }

  const activities: StravaActivity[] = [];
  let skipped = 0;
  // Spalten mit Kommas in Anführungszeichen (z. B. "Distance, km") werden über den Header gefunden.
  rows.slice(1).forEach((row, index) => {
    const rawDate = row[dateColumn] ?? "";
    const date = parseDate(rawDate);
    const rawType = (row[typeColumn] ?? "").trim();
    const duration = parseDuration(row[durationColumn] ?? "", durationUnitHint);
    let distance = distanceColumn >= 0 ? parseNumber(row[distanceColumn] ?? "") : null;
    if (distance !== null && /\(m\)|\bm\b/.test(distanceUnitHint) && !/km/i.test(distanceUnitHint)) distance = distance / 1000;
    if (!rawDate || !date || !rawType || duration === null || duration <= 0) {
      skipped++;
      return;
    }
    const startTime = localIso(date);
    const title = nameColumn >= 0 ? (row[nameColumn] ?? "").trim() : "";
    const content = `${startTime}|${rawType}|${title}|${duration}|${distance ?? ""}|${index}`;
    const externalId =
      idColumn >= 0 && (row[idColumn] ?? "").trim() ? `strava:${row[idColumn].trim()}` : `strava:${hash(content)}`;
    activities.push({
      external_id: externalId,
      start_time: startTime,
      activity_type: normalizeActivityType(rawType),
      duration,
      distance,
      payload_hash: hash(content),
      name: title || undefined,
    });
  });

  return { activities, skipped, headers };
}
