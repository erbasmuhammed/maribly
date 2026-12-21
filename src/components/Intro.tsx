import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { SeaWaves } from "@/components/Brand";

const KEY = "maribly-intro";
/** Ask for the intro on the next screen (call right before or after a real sign-in). */
export function requestIntro() { try { sessionStorage.setItem(KEY, "1"); } catch { /* storage unavailable */ } }
export function cancelIntro() { try { sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ } }
/** True once if an intro was requested; clears the request. */
export function takeIntro() { try { if (sessionStorage.getItem(KEY) !== "1") return false; sessionStorage.removeItem(KEY); return true; } catch { return false; } }

/** Full-screen welcome after sign-in: about 2.5 s, skippable with a click or any key, near-instant with reduced motion. */
export function Intro({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const done = useRef(false);
  const finish = useCallback((delay = 0) => {
    if (done.current) return; done.current = true;
    window.setTimeout(() => setLeaving(true), delay);
    window.setTimeout(onDone, delay + 650);
  }, [onDone]);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => finish(), reduce ? 500 : 2350);
    const key = () => finish();
    window.addEventListener("keydown", key);
    return () => { window.clearTimeout(t); window.removeEventListener("keydown", key); };
  }, [finish]);
  const name = "Maribly";
  return (
    <div role="presentation" aria-hidden onClick={() => finish()} className={cn("intro fixed inset-0 z-[100] grid cursor-pointer place-items-center overflow-hidden", leaving && "intro-leave")}>
      <SeaWaves className="!h-[38%] opacity-90" />
      <div className="relative flex flex-col items-center">
        <div className="relative h-28 w-28">
          <span className="intro-ping" style={{ animationDelay: "380ms" }} />
          <span className="intro-ping" style={{ animationDelay: "900ms" }} />
          <svg viewBox="0 0 32 32" className="intro-mark relative h-28 w-28 drop-shadow-[0_18px_40px_oklch(0.1_0.03_240/0.6)]">
            <rect width="32" height="32" rx="8" fill="oklch(0.31 0.055 238)" />
            <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="none" stroke="oklch(0.79 0.09 225 / 0.35)" strokeWidth="0.6" />
            <path className="intro-draw" style={{ animationDelay: "260ms" }} pathLength={1} d="M8 20.5V11l8 7.5 8-7.5v9.5" fill="none" stroke="oklch(0.79 0.09 225)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <path className="intro-draw" style={{ animationDelay: "760ms" }} pathLength={1} d="M7 25c3-1.8 6-1.8 9 0s6 1.8 9 0" fill="none" stroke="oklch(0.95 0.01 230)" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </div>
        <h1 className="mt-8 text-[44px] font-semibold leading-none tracking-[-0.03em]" style={{ fontStretch: "92%" }}>
          {[...name].map((ch, i) => <span key={i} className="intro-letter" style={{ animationDelay: `${620 + i * 55}ms` }}>{ch}</span>)}
        </h1>
        <span className="intro-line mt-4 h-px w-40 bg-current" />
        <p className="intro-sub mt-4 text-[12px] font-medium uppercase">Maritime cyber threat intelligence</p>
      </div>
    </div>
  );
}
