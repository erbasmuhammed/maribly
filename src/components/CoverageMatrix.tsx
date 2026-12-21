import { forwardRef, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { tacticLabel, type Cell, type CellState } from "@/lib/decision";

export const CELL_STYLE: Record<CellState, { fill: string; label: string }> = {
  covered: { fill: "var(--success)", label: "In the news, already expected" },
  gap: { fill: "var(--warning)", label: "In the news, not expected" },
  quiet: { fill: "var(--slate)", label: "Expected, not in the news yet" },
  equivalent: { fill: "var(--cyan)", label: "In the news, expected (similar)" },
  none: { fill: "var(--muted)", label: "Neither" },
};
/** Text colour per cell state: dark ink on the bright fills, theme text on the muted ones. */
const INK: Record<CellState, string> = { covered: "oklch(0.22 0.04 240)", gap: "oklch(0.24 0.04 60)", equivalent: "oklch(0.22 0.04 240)", quiet: "var(--foreground)", none: "var(--muted-foreground)" };
const CW = 140, CH = 52, HEAD = 36, GAP = 4;

/** Word-wrap a name into at most 2 lines (last line ellipsised only when it still overflows). */
function wrap(t: string, n: number): string[] {
  const out: string[] = []; let cur = "";
  for (const w of t.split(/\s+/)) { if ((cur + " " + w).trim().length > n && cur) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim(); }
  if (cur) out.push(cur);
  if (out.length > 2) return [out[0]!, (out.slice(1).join(" ")).slice(0, n - 1) + "…"];
  return out;
}

/** ATT&CK-style matrix: columns = tactics; a technique appears under each of its tactics. Intensity scales with CTI item count. */
export const CoverageMatrix = forwardRef<SVGSVGElement, { cells: Cell[]; tactics: string[]; framework: string; mini?: boolean }>(function CoverageMatrix({ cells, tactics, framework, mini }, ref) {
  const nav = useNavigate();
  const [hover, setHover] = useState<{ c: Cell; x: number; y: number } | null>(null);
  const cols = tactics.map((t) => cells.filter((c) => c.tech.tactics.includes(t)).sort((a, b) => (b.count - a.count) || a.tech.technique_id.localeCompare(b.tech.technique_id)));
  // Columns stretch to the card when only a few tactics are shown (never narrower than 140 px, never wider than 300 px).
  const box = useRef<HTMLDivElement>(null); const [avail, setAvail] = useState(0);
  useEffect(() => { const el = box.current; if (!el || mini) return; const ro = new ResizeObserver(([e]) => setAvail(e?.contentRect.width ?? 0)); ro.observe(el); return () => ro.disconnect(); }, [mini]);
  const cw = mini ? 70 : Math.max(CW, Math.min(300, Math.floor(avail / Math.max(1, tactics.length)) - GAP)), ch = mini ? 14 : CH;
  const chars = Math.floor((cw - 10) / 5.6);
  const rows = Math.max(1, ...cols.map((c) => c.length));
  const W = tactics.length * (cw + GAP), H = HEAD + rows * (ch + GAP);
  const maxCount = Math.max(1, ...cells.map((c) => c.count));
  const open = (c: Cell) => nav({ to: "/technique/$id", params: { id: c.tech.technique_id }, search: { framework } });
  return (
    <div ref={box} className="relative overflow-x-auto">
      <svg ref={ref} width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="font-sans" role="img" aria-label={`${framework} coverage heatmap`}>
        <defs><pattern id="cov-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="var(--foreground)" strokeWidth="1.4" strokeOpacity="0.35" /></pattern></defs>
        {tactics.map((t, i) => (
          <g key={t} transform={`translate(${i * (cw + GAP)},0)`}>
            <rect width={cw} height={HEAD - 6} className="fill-secondary" rx={6} />
            <text x={cw / 2} y={mini ? 18 : 20} textAnchor="middle" className="fill-foreground" fontSize={mini ? 8 : 11} fontWeight={600}>{tacticLabel(t).slice(0, mini ? 14 : Math.floor(cw / 6.4))}</text>
            {cols[i]!.map((c, j) => {
              const st = CELL_STYLE[c.state];
              const op = c.state === "none" ? 1 : c.state === "quiet" ? 0.35 : 0.35 + 0.65 * (c.count / maxCount);
              const ink = op > 0.6 ? INK[c.state] : c.state === "none" ? "var(--muted-foreground)" : "var(--foreground)";
              return (
                <g key={c.tech.technique_id} transform={`translate(0,${HEAD + j * (ch + GAP)})`} className="cursor-pointer" tabIndex={0} role="link" aria-label={`${c.tech.technique_id} ${c.tech.name}: ${st.label}`}
                  onMouseEnter={() => setHover({ c, x: i * (cw + GAP), y: HEAD + j * (ch + GAP) })} onMouseLeave={() => setHover(null)} onClick={() => open(c)} onKeyDown={(e) => e.key === "Enter" && open(c)}>
                  <rect width={cw} height={ch} rx={mini ? 2 : 6} data-cell={c.state} style={{ fill: st.fill }} fillOpacity={op} className="stroke-border" strokeWidth={0.5} />
                  {c.state === "equivalent" && <rect width={cw} height={ch} rx={mini ? 2 : 6} fill="url(#cov-hatch)" pointerEvents="none" />}
                  {!mini && <>
                    <title>{`${c.tech.name} · ${c.tech.technique_id}`}</title>
                    {wrap(c.tech.name, chars).map((ln, k) => <text key={k} x={8} y={16 + k * 13} fontSize={11} style={{ fill: ink }} fontWeight={600}>{ln}</text>)}
                    <text x={8} y={45} fontSize={9.5} style={{ fill: ink }} fillOpacity={0.75}>{c.tech.technique_id}{c.legacy.length ? ` · ${c.legacy[0]}` : ""}{c.count ? ` · ${c.count} items` : ""}</text>
                  </>}
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      {hover && (
        <div className="pointer-events-none absolute z-10 w-64 rounded-md border bg-popover p-2 text-xs shadow-md" style={{ left: Math.min(hover.x, W - 260), top: hover.y + ch + 4 }}>
          <div className="font-medium">{hover.c.tech.technique_id} · {hover.c.tech.name}</div>
          {hover.c.legacy.length > 0 && <div className="text-muted-foreground">Legacy: {hover.c.legacy.join(", ")}</div>}
          <div className="mt-1">{CELL_STYLE[hover.c.state].label} · {hover.c.count} CTI item(s)</div>
          {hover.c.components.length > 0 && <div>Seen on: {hover.c.components.join(", ")}</div>}
          {hover.c.baselineComps.length > 0 && <div>Expected for: {hover.c.baselineComps.slice(0, 8).join(", ")}{hover.c.baselineComps.length > 8 ? "…" : ""}</div>}
          {hover.c.latest && <div className="mt-1 truncate">Latest: {hover.c.latest.title}</div>}
        </div>
      )}
    </div>
  );
});

export function CoverageLegend() {
  return <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">{Object.values(CELL_STYLE).map((s) => <span key={s.label} className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-sm border" style={{ background: s.label === "In the news, expected (similar)" ? `repeating-linear-gradient(45deg, color-mix(in oklch, var(--foreground) 35%, transparent) 0 1.5px, transparent 1.5px 4px), ${s.fill}` : s.fill }} />{s.label}</span>)}<span>Darker = more news items</span></div>;
}
