const NGA_RE = /\b(GPS|GNSS|GLONASS|GALILEO|BEIDOU|PNT|AIS|JAMMING|SPOOFING|NAVIGATION SIGNAL)\b/;
const MON: Record<string, number> = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
/** NGA Maritime Safety Information broadcast warnings: only GNSS/AIS interference warnings are kept. */
export function parseNgaWarnings(json: unknown) {
  const j = json as { "broadcast-warn": { msgYear: number; msgNumber: number; navArea: string; subregion: string; text: string; issueDate: string; authority: string }[] };
  return j["broadcast-warn"].filter((w) => NGA_RE.test(w.text)).map((w) => {
    const m = /^(\d{2})(\d{2})(\d{2})Z ([A-Z]{3}) (\d{4})$/.exec(w.issueDate.trim());
    const pub = m ? new Date(Date.UTC(+m[5]!, MON[m[4]!] ?? 0, +m[1]!, +m[2]!, +m[3]!)).toISOString() : null;
    const first = w.text.split("\n").map((l) => l.trim()).filter(Boolean);
    const title = `NAVAREA ${w.navArea} ${w.msgNumber}/${w.msgYear}: ${(first.find((l) => NGA_RE.test(l)) ?? first[0] ?? "").replace(/^\d+\.\s*/, "").slice(0, 160)}`;
    const content = `NGA broadcast warning NAVAREA ${w.navArea} ${w.msgNumber}/${w.msgYear} (issued ${w.issueDate}, authority ${w.authority}).\n\n${w.text}`;
    return { url: `https://msi.nga.mil/NavWarnings?navArea=${w.navArea}&msg=${w.msgNumber}-${w.msgYear}`, title, summary: content.slice(0, 700), content, published_at: pub };
  });
}

