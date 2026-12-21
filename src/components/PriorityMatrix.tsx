import { forwardRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { LAYER_COLOR, type PriorityRow } from "@/lib/decision";

const W = 720, H = 440, P = { l: 56, r: 24, t: 24, b: 48 };

/** Scatter: x = architectural impact (0–1), y = CTI activity; quadrant guides at medians. */
export const PriorityMatrix = forwardRef<SVGSVGElement, { rows: PriorityRow[]; medianImpact: number; medianActivity: number; compact?: boolean; xLabel: string }>(function PriorityMatrix({ rows, medianImpact, medianActivity, compact, xLabel }, ref) {
  const nav = useNavigate();
  const [hover, setHover] = useState<PriorityRow | null>(null);
  const maxA = Math.max(1e-6, ...rows.map((r) => r.activity)) * 1.1;
  const maxG = Math.max(1, ...rows.map((r) => r.openGaps));
  const x = (v: number) => P.l + v * (W - P.l - P.r), y = (v: number) => H - P.b - (v / maxA) * (H - P.t - P.b);
  const mx = x(medianImpact), my = y(medianActivity);
  // Zero-activity dots share y = 0: stack them in bins along x so they don't overlap.
  const stackY = new Map<string, number>(); const bins = new Map<number, number>();
  for (const r of [...rows].filter((r) => r.activity === 0).sort((a, b) => a.impact - b.impact)) {
    const bin = Math.round(x(r.impact) / 14); const n = bins.get(bin) ?? 0; bins.set(bin, n + 1);
    stackY.set(r.c.id, H - P.b - 6 - n * 10);
  }
  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full font-sans" role="img" aria-label="Component priority matrix">
        <rect x={P.l} y={P.t} width={W - P.l - P.r} height={H - P.t - P.b} className="fill-card stroke-border" />
        <line x1={mx} x2={mx} y1={P.t} y2={H - P.b} className="stroke-muted-foreground" strokeDasharray="4 4" opacity={0.6} />
        <line x1={P.l} x2={W - P.r} y1={my} y2={my} className="stroke-muted-foreground" strokeDasharray="4 4" opacity={0.6} />
        {[["Act now", W - P.r - 8, P.t + 16, "end", "fill-destructive"], ["Watch", P.l + 8, P.t + 16, "start", "fill-warning-foreground"], ["Critical but quiet", W - P.r - 8, H - P.b - 8, "end", "fill-primary"], ["Low priority", P.l + 8, H - P.b - 8, "start", "fill-muted-foreground"]].map(([l, tx, ty, a, cls]) =>
          <text key={l as string} x={tx as number} y={ty as number} textAnchor={a as "end"} className={`${cls} text-[12px] font-semibold`} opacity={0.85}>{l}</text>)}
        <text x={(P.l + W - P.r) / 2} y={H - 12} textAnchor="middle" className="fill-muted-foreground text-[12px]">Architectural impact — {xLabel} →</text>
        <text x={16} y={(P.t + H - P.b) / 2} textAnchor="middle" transform={`rotate(-90 16 ${(P.t + H - P.b) / 2})`} className="fill-muted-foreground text-[12px]">News activity →</text>
        {[0, 0.5, 1].map((t) => <text key={t} x={x(t)} y={H - P.b + 16} textAnchor="middle" className="fill-muted-foreground text-[10px]">{t.toFixed(1)}</text>)}
        {rows.map((r) => {
          const rad = 4 + (r.openGaps / maxG) * 10;
          const zero = stackY.has(r.c.id); const cy = stackY.get(r.c.id) ?? y(r.activity); const r0 = zero ? Math.min(rad, 4.5) : rad;
          return (
            <g key={r.c.id} className="cursor-pointer" onMouseEnter={() => setHover(r)} onMouseLeave={() => setHover(null)} onClick={() => nav({ to: "/component/$id", params: { id: r.c.id } })}
              tabIndex={0} role="link" aria-label={`${r.c.id} ${r.c.name}: ${r.quadrant}`} onKeyDown={(e) => e.key === "Enter" && nav({ to: "/component/$id", params: { id: r.c.id } })}>
              <circle cx={x(r.impact)} cy={cy} r={hover?.c.id === r.c.id ? r0 + 2 : r0} data-layer={r.c.layer} style={{ fill: LAYER_COLOR[r.c.layer] ?? "var(--muted-foreground)" }} fillOpacity={0.75} className="stroke-background" strokeWidth={1.5} />
              {((!zero && (!compact || r.activity >= medianActivity)) || hover?.c.id === r.c.id) && <text x={x(r.impact) > W - 80 ? x(r.impact) - r0 - 4 : x(r.impact) + r0 + 4} y={cy - r0 - 3} textAnchor={x(r.impact) > W - 80 ? "end" : "start"} className="fill-foreground text-[10px]">{r.c.id}</text>}
            </g>
          );
        })}
      </svg>
      {hover && (
        <div className="pointer-events-none absolute z-10 w-64 rounded-md border bg-popover p-2 text-xs shadow-md" style={{ left: `${Math.min(70, (x(hover.impact) / W) * 100)}%`, top: `${((stackY.get(hover.c.id) ?? y(hover.activity)) / H) * 100}%` }}>
          <div className="font-medium">{hover.c.id} · {hover.c.name}</div>
          <div className="mt-1 text-muted-foreground">{hover.quadrant} · {hover.directItems} direct{hover.downstreamItems ? ` · ${hover.downstreamItems} downstream` : ""} items · {hover.openGaps} open gaps</div>
          {hover.topTechniques.length > 0 && <div className="mt-1">Top: {hover.topTechniques.join(", ")}</div>}
          {hover.latest && <div className="mt-1 truncate">Latest: {hover.latest.title}</div>}
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
        {Object.entries(LAYER_COLOR).map(([l, c]) => <span key={l} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{l}</span>)}
        <span>Dot size = open gaps</span><span>Zero-activity components are stacked on the axis; hover for labels</span>
      </div>
      {!compact && rows.some((r) => r.activity === 0) && (
        <div className="mt-3 border-t pt-2 text-[11px]">
          <div className="mb-1 font-medium text-muted-foreground">No CTI activity in this window · {rows.filter((r) => r.activity === 0).length}</div>
          <div className="flex flex-wrap gap-1">{rows.filter((r) => r.activity === 0).sort((a, b) => b.impact - a.impact).map((r) => (
            <button key={r.c.id} onClick={() => nav({ to: "/component/$id", params: { id: r.c.id } })} onMouseEnter={() => setHover(r)} onMouseLeave={() => setHover(null)}
              className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 hover:bg-muted"><span className="h-2 w-2 rounded-full" style={{ background: LAYER_COLOR[r.c.layer] }} /><span className="font-mono">{r.c.id}</span><span className="text-muted-foreground">{r.c.short_name || r.c.name}</span></button>
          ))}</div>
        </div>
      )}
    </div>
  );
});
