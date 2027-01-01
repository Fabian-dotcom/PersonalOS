export function parseMetricValue(metric: { type: string; input_component?: string }, raw: unknown): unknown {
  if (typeof raw === "object" && raw !== null) return JSON.stringify(raw);
  if (metric.type === "boolean") return raw === true || raw === "true";
  if (metric.type === "integer" || metric.type === "number") {
    const value = Number(String(raw).replace(",", "."));
    return Number.isFinite(value) ? value : null;
  }
  return String(raw ?? "").trim();
}

export function parseStoredValue(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  if (raw.startsWith("{") || raw.startsWith("[")) {
    try { return JSON.parse(raw); } catch { return raw; }
  }
  return raw;
}

export function hasMetricValue(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return false;
  if (typeof value === "object") return Object.values(value as Record<string, unknown>).some(hasMetricValue);
  return true;
}
