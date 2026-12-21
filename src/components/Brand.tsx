import { cn } from "@/lib/utils";

/** Maribly mark: an M riding a swell. Same drawing as /favicon.svg. */
export function MariblyMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("h-8 w-8 shrink-0", className)} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <rect width="32" height="32" rx="8" fill="oklch(0.31 0.055 238)" />
      <path d="M8 20.5V11l8 7.5 8-7.5v9.5" fill="none" stroke="oklch(0.79 0.09 225)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7 25c3-1.8 6-1.8 9 0s6 1.8 9 0" fill="none" stroke="oklch(0.95 0.01 230)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function MariblyWordmark({ className, sub = true }: { className?: string; sub?: boolean }) {
  return (
    <span className={cn("flex flex-col leading-none", className)}>
      <span className="text-[17px] font-semibold tracking-[-0.02em]" style={{ fontStretch: "92%" }}>Maribly</span>
      {sub && <span className="mt-1 text-[11px] font-normal opacity-60">Maritime CTI mapper</span>}
    </span>
  );
}

const WAVE = "M0,60 C150,22 450,98 600,60 C750,22 1050,98 1200,60 L1200,160 L0,160 Z";
/** Slow, layered swell for dark brand surfaces. Decorative; motion stops with reduced-motion. */
export function SeaWaves({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("sea-waves pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden", className)}>
      {[{ y: 0, o: 0.16, d: "34s" }, { y: 26, o: 0.11, d: "48s", r: true }, { y: 52, o: 0.08, d: "64s" }].map((w, i) => (
        <svg key={i} viewBox="0 0 1200 160" preserveAspectRatio="none" className="sea-wave absolute bottom-0 left-0 h-full w-[200%]"
          style={{ animationDuration: w.d, animationDirection: w.r ? "reverse" : "normal", transform: `translateY(${w.y}px)` }}>
          <path d={WAVE} fill="var(--sidebar-primary)" fillOpacity={w.o} />
        </svg>
      ))}
    </div>
  );
}
