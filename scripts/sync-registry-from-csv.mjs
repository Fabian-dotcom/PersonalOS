import fs from "node:fs";

const registryPath = "registry/registry.json";
const registry = JSON.parse(fs.readFileSync(registryPath, "utf8"));
const rows = parseCsv(fs.readFileSync("messdaten.csv", "utf8").replace(/^\uFEFF/, ""));
const header = rows.shift();
const col = (name) => header.indexOf(name);
const slug = (value) => value.toLocaleLowerCase("de-DE")
  .replace(/[äöüß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[c])
  .replace(/\([^)]*\)/g, "")
  .replace(/[^a-z0-9]+/g, "_")
  .replace(/^_+|_+$/g, "");
const frequency = { Täglich: "daily", Wöchentlich: "weekly", Monatlich: "monthly", Quartal: "quarterly", "Pro Ereignis": "event" };
const priority = { A: "core", B: "extended", C: "later" };
const metrics = new Map(registry.metrics.map((metric) => [metric.id, metric]));
const seen = new Map();
const missing = [];
const mismatchedDuplicates = [];

for (const raw of rows) {
  const row = {
    name: (raw[col("Was tracken")] ?? "").trim(),
    category: (raw[col("Bereich")] ?? "").trim(),
    priority: (raw[col("Prio")] ?? "").trim().toUpperCase(),
    frequency: (raw[col("Wie oft")] ?? "").trim(),
    unit: (raw[col("Einheit / Format")] ?? "").trim(),
    capture: (raw[col("Erfassung")] ?? "").trim(),
  };
  if (!row.name) continue;
  if (!frequency[row.frequency] || !priority[row.priority] || !row.unit || !row.capture) {
    throw new Error(`CSV-Zeile ohne gültige Trackingdefinition: ${row.name}`);
  }
  const csvId = slug(row.name);
  const id = registry.aliases?.[csvId] ?? csvId;
  const metric = metrics.get(id);
  if (!metric) { missing.push({ csvId, name: row.name }); continue; }
  const duplicate = seen.get(id);
  if (duplicate && (duplicate.frequency !== row.frequency || duplicate.priority !== row.priority || duplicate.unit !== row.unit || duplicate.category !== row.category)) {
    mismatchedDuplicates.push({ id, first: duplicate, current: row });
    continue;
  }
  seen.set(id, row);
  Object.assign(metric, {
    name: row.name,
    frequency: frequency[row.frequency],
    priority: priority[row.priority],
    csv_category: row.category,
    csv_capture: row.capture,
    csv_prio: row.priority,
    enabled: true,
  });
  applyInputDefinition(metric, row);
}

if (missing.length || mismatchedDuplicates.length) {
  throw new Error(`Registry/CSV-Mapping unvollständig: ${JSON.stringify({ missing, mismatchedDuplicates }, null, 2)}`);
}

for (const metric of registry.metrics) {
  if (seen.has(metric.id)) continue;
  // Keep the existing automatic integration metrics; unused manual seed rows are disabled.
  if (metric.csv_capture === undefined && metric.frequency !== "automatic") metric.enabled = false;
  if (metric.frequency === "automatic") metric.input_component = "automatic";
  else metric.input_component ??= inputForUnit(metric.unit, metric.type);
  metric.comparable ??= ["time_stepper", "duration_stepper", "number_stepper", "decimal_input", "rating_scale", "boolean_toggle", "enum_chips"].includes(metric.input_component);
  metric.required ??= false;
}

registry.units = [...new Set([...registry.units, ...registry.metrics.map((metric) => metric.unit), "enum", "structured", "photo", "video", "location", "date_range"])];
registry.known_sources = [...new Set([...(registry.known_sources ?? []), "strava"])];
registry.version = "1.3.0";
registry.updated = new Date().toISOString().slice(0, 10);
registry.imported_from = "messdaten.csv (Frequenz, Priorität und Eingabeformat als Source of Truth)";
fs.writeFileSync(registryPath, `${JSON.stringify(registry, null, 2)}\n`, "utf8");
console.log(`CSV-Zeilen: ${seen.size}; Registry: ${registry.metrics.length}; aktiv: ${registry.metrics.filter((metric) => metric.enabled).length}; Aliase: ${Object.keys(registry.aliases ?? {}).length}`);

function applyInputDefinition(metric, row) {
  const raw = row.unit;
  let unit = raw;
  let type = metric.type;
  let input = "text_input";
  let options;
  let fields;
  let allowCustom = false;

  if (raw === "Ja/Nein") { unit = "bool"; type = "boolean"; input = "boolean_toggle"; options = ["Ja", "Nein"]; }
  else if (/^(1–10|0–5|0–3)$/.test(raw)) { unit = ({ "1–10": "scale_1_10", "0–5": "scale_0_5", "0–3": "scale_0_3" })[raw]; type = "integer"; input = "rating_scale"; }
  else if (raw === "Uhrzeit") { unit = "time"; type = "string"; input = "time_stepper"; }
  else if (raw === "Datum") { unit = "date"; type = "string"; input = "date_picker"; }
  else if (raw === "Von–bis") { unit = "date_range"; type = "string"; input = "date_range"; }
  else if (raw === "Foto") { unit = "photo"; type = "string"; input = "media_picker"; }
  else if (raw === "Video") { unit = "video"; type = "string"; input = "media_picker"; }
  else if (["Zuhause/woanders", "Schule/frei/Ferien", "Auswahl", "Art"].includes(raw)) {
    unit = "enum"; type = "string"; input = "enum_chips"; allowCustom = raw === "Auswahl" || raw === "Art";
    if (raw === "Zuhause/woanders") options = ["Zuhause", "Woanders"];
    if (raw === "Schule/frei/Ferien") options = ["Schule", "Frei", "Ferien"];
  } else if (raw === "Körperstelle" || raw === "Ort") { unit = "location"; type = "string"; input = "location_input"; }
  else if (/je Bereich|,|\//.test(raw)) {
    unit = "structured"; type = "string"; input = raw.includes("1–10") ? "structured_rating" : "structured_form";
    fields = raw.toLowerCase().startsWith("von") && raw.toLowerCase().includes("bis") ? ["Von", "Bis"] : structuredFields(raw);
  } else if (["min", "h", "s", "min:s", "min/km"].includes(raw)) {
    unit = ({ "min:s": "min_sec", "min/km": "min_per_km" })[raw] ?? raw; type = "number"; input = "duration_stepper";
  } else if (raw === "Anzahl" || raw === "Portionen" || raw === "Getränke" || raw === "1 Satz" || raw === "Seiten" || raw === "Wort" || raw === "Stunden") {
    unit = raw === "Portionen" ? "portion" : "count"; type = "integer"; input = "number_stepper";
  } else if (raw === "Text" || raw === "Name" || raw === "Aufgabe" || raw === "Titel" || raw === "Gericht" || raw === "Ergebnis") {
    unit = "text"; type = "string"; input = "text_input";
  } else {
    const unitMap = { "€": "eur", "%": "percent", "°C": "celsius", "ml/kg/min": "vo2max", "Watt": "watt", "m": "m", "km": "km", "cm": "cm", "kg": "kg", "bpm": "bpm", "ms": "ms", "spm": "spm", "g": "g", "l": "l" };
    unit = unitMap[raw] ?? raw.toLowerCase(); type = "number"; input = "decimal_input";
  }

  if (metric.id === "heute_nichts_getrackt") {
    unit = "enum"; type = "string"; input = "enum_chips";
    options = ["Vergessen", "Keine Zeit", "Zu viel los", "Nicht passend", "Technisches Problem"];
    allowCustom = true;
  } else if (metric.id === "training_ausgefallen_grund") {
    unit = "enum"; type = "string"; input = "enum_chips";
    options = ["Keine Zeit", "Müde", "Krank oder verletzt", "Plan geändert", "Kein Zugang"];
    allowCustom = true;
  }

  if (row.capture === "Auto") { input = "automatic"; metric.sources = [...new Set(metric.sources.filter((source) => source !== "manual"))]; }
  else if (row.capture === "Berechnet") { input = "computed"; metric.sources = [...new Set([...metric.sources.filter((source) => source !== "manual"), "athleticos"])]; }
  else if (["Eingabe", "1 Tipp"].includes(row.capture)) metric.sources = [...new Set([...metric.sources, "manual"])];
  if (metric.id === "workout_minutes") metric.sources = [...new Set([...metric.sources, "strava"])];
  else if (row.capture === "Uhr") {
    metric.sources = [...new Set([...metric.sources.filter((source) => source !== "manual"), "garmin"])];
    if (["bedtime", "wake_time", "sleep_duration", "workout_minutes", "run_km"].includes(metric.id)) metric.sources.push("manual");
    input = metric.sources.includes("manual") ? input : "automatic";
  }
  metric.unit = unit;
  metric.type = type;
  metric.input_component = input;
  metric.options = options;
  metric.subfields = fields;
  metric.allow_custom = allowCustom;
  metric.comparable = ["time_stepper", "duration_stepper", "number_stepper", "decimal_input", "rating_scale", "boolean_toggle", "enum_chips"].includes(input);
  metric.required = false;
}

function inputForUnit(unit, type) {
  if (unit === "time") return "time_stepper";
  if (unit === "date") return "date_picker";
  if (unit.startsWith("scale_")) return "rating_scale";
  if (unit === "bool" || type === "boolean") return "boolean_toggle";
  if (unit === "text" || type === "string") return "text_input";
  return "decimal_input";
}

function structuredFields(format) {
  const parts = format.split(/,|\//).map((part) => part.trim()).filter(Boolean);
  return parts.map((part, index) => {
    if (index === 0 && /^[€%kgcms]+$/i.test(part)) return "Wert";
    return part;
  });
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (char !== "\r") cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
