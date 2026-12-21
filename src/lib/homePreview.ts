/** Only renderable fields from three public headlines. Never store reports,
 * evidence, session credentials, review data or analysis records here. */
export type HomeHeadline = {
  id: string;
  title: string;
  date: string;
  source: string;
  criterion: string;
  parts: string[];
  scenario?: string | null;
};
export type HomePreview = {
  latest: HomeHeadline[];
  week: number;
  parts: number;
  gaps: number;
};
const KEY = "maribly:home:v1";
const TTL = 5 * 60_000;

function validHeadline(h: HomeHeadline) {
  return !!h && typeof h.id === "string" && typeof h.title === "string" &&
    typeof h.date === "string" && Number.isFinite(Date.parse(h.date)) &&
    typeof h.source === "string" && typeof h.criterion === "string" &&
    (h.scenario == null || typeof h.scenario === "string") &&
    Array.isArray(h.parts) && h.parts.length <= 3 && h.parts.every(p => typeof p === "string");
}

export function readHome(scope: string, now = Date.now()): HomePreview | null {
  if (!scope) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!saved || saved.scope !== scope || !Number.isFinite(saved.at) ||
        now < saved.at || now - saved.at >= TTL) return null;
    const value: HomePreview = saved.value;
    if (!value || !Array.isArray(value.latest) || value.latest.length > 3 ||
        !value.latest.every(validHeadline) ||
        ![value.week, value.parts, value.gaps].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
    return value;
  } catch { return null; }
}

export function rememberHome(scope: string, value: HomePreview, at = Date.now()) {
  if (!scope) return;
  try { localStorage.setItem(KEY, JSON.stringify({ scope, value, at })); } catch { /* optional */ }
}

export function forgetHome() {
  try { localStorage.removeItem(KEY); } catch { /* optional */ }
}
