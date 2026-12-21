// A small side view of the reference ship with the parts a news item concerns lit up. Shown in a news row when the
// publisher gave no photo, so every row has a picture and the picture says where the story hits the ship.
// Plain SVG (no 3D), positions taken from the 3D ship layout (src/components/ship/layout.ts), side view only.
import { useId } from "react";

/** Side-view positions (x along the ship, bow at +x; y up, waterline 0) of the physical parts, as in layout.ts. */
const L1: Record<string, [number, number]> = {
  "1.3.4": [-3, 6.75], "1.3.2": [-3.35, 6.05], "1.1.4": [-2.65, 6.05], "1.3.3": [-3.5, 4.95], "1.4.5": [-2.5, 4.95],
  "1.1.3": [-4.0, 4.0], "1.1.1": [-2.2, 3.75], "1.1.2": [-4.6, 3.75], "1.1.5": [-3.4, 3.75],
  "1.4.2": [-1.4, 2.95], "1.4.4": [-1.7, 2.95], "1.3.1": [-1.35, 2.2], "1.3.5": [-1.8, 1.55], "1.4.1": [-1.4, 1.55], "1.4.7": [-1.2, 1.15],
  "1.4.3": [4.6, -1.0], "1.4.6": [0.6, -1.1], "1.2.1": [-5.5, 0.45], "1.2.4": [-4.8, -0.15], "1.2.5": [-6.25, -0.15], "1.2.2": [-7.3, -0.9], "1.2.3": [-7.9, -0.35],
};
const DECK = { "2": 8.2, "3": 10.2 } as const;
const LAYER = { "1": "#7cb8f0", "2": "#b49cf5", "3": "#6fd4c8" } as const;
const X = (x: number) => 80 + x * 8.2;
const Y = (y: number) => 72 - y * 6;

function pos(id: string): [number, number] | null {
  const layer = id.split(".")[0];
  if (layer === "1") return L1[id] ?? null;
  const k = Number(id.split(".")[1] ?? 1);
  if (layer === "2") return [-6.2 + (k - 1) * 1.75, DECK["2"]];
  if (layer === "3") return [-4.8 + (k - 1) * 3.1, DECK["3"]];
  return null;
}

export function PartTile({ parts, className }: { parts: string[]; className?: string }) {
  const uid = useId().replace(/:/g, "");
  const lit = parts.map((id) => ({ id, p: pos(id) })).filter((x): x is { id: string; p: [number, number] } => !!x.p);
  const layers = new Set(parts.map((id) => id.split(".")[0]));
  return (
    <svg viewBox="0 0 160 100" className={className} role="img" aria-label="Ship parts concerned" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={`sky${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#071825" /><stop offset="0.72" stopColor="#0f2f45" /><stop offset="0.72" stopColor="#0c3550" /><stop offset="1" stopColor="#061a28" /></linearGradient>
        <radialGradient id={`glow${uid}`}><stop offset="0" stopColor="#ffb27a" stopOpacity="0.95" /><stop offset="0.35" stopColor="#f08a4b" stopOpacity="0.55" /><stop offset="1" stopColor="#f08a4b" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="160" height="100" fill={`url(#sky${uid})`} />
      {/* software layers as glass decks above the ship */}
      {(["3", "2"] as const).map((l) => <rect key={l} x={X(-7.4)} y={Y(DECK[l]) - 1.2} width={X(6.6) - X(-7.4)} height="2.4" rx="1.2"
        fill={LAYER[l]} opacity={layers.has(l) ? 0.32 : 0.1} />)}
      {/* hull, deck cargo, bridge, funnel, mast */}
      <path d={`M${X(-8.2)} ${Y(1.25)} L${X(6.3)} ${Y(1.35)} Q${X(7.6)} ${Y(1.4)} ${X(7.9)} ${Y(1.9)} L${X(6.7)} ${Y(-0.9)} Q${X(5.2)} ${Y(-1.5)} ${X(-6.5)} ${Y(-1.4)} Q${X(-8)} ${Y(-1.2)} ${X(-8.2)} ${Y(0)} Z`} fill="#173a52" stroke="#2f5a76" strokeWidth="0.6" />
      <path d={`M${X(-8.05)} ${Y(-0.05)} L${X(7.05)} ${Y(-0.05)}`} stroke="#8a4a3a" strokeWidth="1.6" opacity="0.8" />
      {[-1.1, 0.0, 1.1, 2.2, 3.3, 4.4].map((x, i) => <rect key={x} x={X(x)} y={Y(1.35 + (i % 3 === 1 ? 1.4 : 1.0))} width="8.2" height={(i % 3 === 1 ? 1.4 : 1.0) * 6} rx="0.6"
        fill={["#2f6f95", "#3f8f8a", "#b98b3e", "#56738a", "#8a5a48", "#2f6f95"][i]} opacity="0.85" />)}
      <rect x={X(-5.1)} y={Y(3.4)} width={X(-2.2) - X(-5.1)} height={Y(1.25) - Y(3.4)} rx="0.8" fill="#c9d8e1" opacity="0.92" />
      <rect x={X(-4.7)} y={Y(3.05)} width={X(-2.5) - X(-4.7)} height="2" fill="#0a1a26" opacity="0.8" />
      <rect x={X(-5.7)} y={Y(3.9)} width="4.6" height={Y(1.25) - Y(3.9)} rx="0.8" fill="#c9d8e1" opacity="0.85" />
      <line x1={X(-3)} y1={Y(3.4)} x2={X(-3)} y2={Y(6.9)} stroke="#b7c9d4" strokeWidth="0.8" />
      <line x1={X(-3.6)} y1={Y(6.0)} x2={X(-2.4)} y2={Y(6.0)} stroke="#b7c9d4" strokeWidth="0.6" />
      {/* water line */}
      <path d={`M0 ${Y(0) + 1} Q20 ${Y(0) - 1} 40 ${Y(0) + 1} T80 ${Y(0) + 1} T120 ${Y(0) + 1} T160 ${Y(0) + 1}`} stroke="#8fd3f5" strokeWidth="0.5" fill="none" opacity="0.35" />
      {/* the parts this story concerns */}
      {lit.map(({ id, p }, i) => <g key={id}>
        <circle cx={X(p[0])} cy={Y(p[1])} r={i === 0 ? 11 : 8} fill={`url(#glow${uid})`} />
        <circle cx={X(p[0])} cy={Y(p[1])} r={i === 0 ? 2.6 : 2} fill="#ffd2ae" stroke="#f08a4b" strokeWidth="0.8" />
        {i === 0 && <circle cx={X(p[0])} cy={Y(p[1])} r="5.5" fill="none" stroke="#f08a4b" strokeWidth="0.6" opacity="0.7" />}
      </g>)}
    </svg>
  );
}
