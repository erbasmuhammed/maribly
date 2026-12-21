// Arrows for replaying an attack path on the 3D ship. Pure and deterministic: it only connects the parts the
// stored attack path already lists, in its phase order, and the dependency reach it already computed.
//  - phase 1 parts get an arrow from the entry marker (outside the ship);
//  - each later phase's parts get one arrow from the nearest part of the previous phase that had parts
//    (no arrow when the same part carries on: it only pulses);
//  - the final step draws the "could reach next" links (via -> part), which are architecture dependencies.

export type FlowHop = { step: number; kind: "entry" | "attack" | "reach"; from: string | null; to: string };

export function flowHops(stages: string[][], reach: { id: string; via: string }[], dist: (a: string, b: string) => number): FlowHop[] {
  const hops: FlowHop[] = [];
  let prev: string[] = [];
  stages.forEach((parts, step) => {
    for (const to of new Set(parts)) {
      if (!prev.length) { hops.push({ step, kind: "entry", from: null, to }); continue; }
      const from = prev.includes(to) ? to : prev.reduce((best, s) => (dist(s, to) < dist(best, to) ? s : best));
      hops.push({ step, kind: "attack", from, to });
    }
    if (parts.length) prev = [...new Set(parts)];
  });
  for (const r of reach) if (r.via !== r.id) hops.push({ step: stages.length, kind: "reach", from: r.via, to: r.id });
  return hops;
}

/** Ship page replay (one part per step): each part gets an arrow from an earlier part only when the article
 * itself states the movement (an evidence link from -> to); otherwise from the entry marker. The last step
 * draws the dependency reach (via -> part). */
export function flowHopsFromParts(parts: string[], links: { from: string; to: string }[], reach: { id: string; via: string }[]): FlowHop[] {
  const hops: FlowHop[] = [];
  parts.forEach((to, step) => {
    const from = links.find((l) => l.to === to && parts.indexOf(l.from) >= 0 && parts.indexOf(l.from) < step)?.from ?? null;
    hops.push(from ? { step, kind: "attack", from, to } : { step, kind: "entry", from: null, to });
  });
  for (const r of reach) if (r.via !== r.id) hops.push({ step: parts.length, kind: "reach", from: r.via, to: r.id });
  return hops;
}
