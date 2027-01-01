import fs from "node:fs";

const registry = JSON.parse(fs.readFileSync("registry/registry.json", "utf8"));
const csv = parseCsv(fs.readFileSync("messdaten.csv", "utf8").replace(/^\uFEFF/, ""));
const header = csv.shift();
const col = (name) => header.indexOf(name);
const slug = (value) => value.toLocaleLowerCase("de-DE")
  .replace(/[äöüß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[c])
  .replace(/\([^)]*\)/g, "")
  .replace(/[^a-z0-9]+/g, "_")
  .replace(/^_+|_+$/g, "");
const rows = csv.map((row, index) => ({
  line: index + 2,
  name: (row[col("Was tracken")] ?? "").trim(),
  category: (row[col("Bereich")] ?? "").trim(),
  priority: (row[col("Prio")] ?? "").trim(),
  frequency: (row[col("Wie oft")] ?? "").trim(),
  unit: (row[col("Einheit / Format")] ?? "").trim(),
  capture: (row[col("Erfassung")] ?? "").trim(),
})).filter((row) => row.name);

const bySlug = new Map();
for (const row of rows) {
  const key = slug(row.name);
  const matches = bySlug.get(key) ?? [];
  matches.push(row);
  bySlug.set(key, matches);
}
const byId = new Map(registry.metrics.map((metric) => [metric.id, metric]));
const missing = [];
const mismatches = [];
const frequency = { Täglich: "daily", Wöchentlich: "weekly", Monatlich: "monthly", Quartal: "quarterly", "Pro Ereignis": "event" };
const priority = { A: "core", B: "extended", C: "later" };
for (const [key, values] of bySlug) {
  const targetId = registry.aliases?.[key] ?? key;
  const metric = byId.get(targetId);
  if (!metric) { missing.push({ key, names: values.map((value) => value.name) }); continue; }
  for (const row of values) {
    if (metric.frequency !== frequency[row.frequency] || metric.priority !== priority[row.priority] || metric.csv_capture !== row.capture || !metric.enabled) {
      mismatches.push({ key, metric: targetId, row: { name: row.name, frequency: row.frequency, priority: row.priority, capture: row.capture }, actual: { frequency: metric.frequency, priority: metric.priority, capture: metric.csv_capture, enabled: metric.enabled } });
    }
  }
}
const duplicateNames = [...bySlug.entries()].filter(([, values]) => values.length > 1);
console.log(JSON.stringify({
  csvNamedRows: rows.length,
  uniqueNames: bySlug.size,
  csvDuplicateSlugs: duplicateNames.map(([key, values]) => ({ key, values })),
  metrics: registry.metrics.length,
  enabled: registry.metrics.filter((metric) => metric.enabled).length,
  aliasCount: Object.keys(registry.aliases ?? {}).length,
  missing,
  mismatches,
}, null, 2));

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
