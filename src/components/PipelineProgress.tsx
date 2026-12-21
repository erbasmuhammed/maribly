import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export const STEPS = ["Extract", "Validate", "Map", "Propagate"] as const;

/** Visual progress for the server-side pipeline (the call is a single request, so later steps advance on a timer). */
export function PipelineProgress({ active, done }: { active: boolean; done: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!active) { setStep(0); return; }
    const t = [setTimeout(() => setStep(1), 25000), setTimeout(() => setStep(2), 45000), setTimeout(() => setStep(3), 60000)];
    return () => t.forEach(clearTimeout);
  }, [active]);
  if (!active && !done) return null;
  return (
    <ol className="flex flex-wrap items-center gap-2">
      {STEPS.map((s, i) => {
        const complete = done || i < step; const current = !done && i === step;
        return (
          <li key={s} className="flex items-center gap-2">
            <span className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ease-ui",
              complete ? "border-success/40 bg-success/10 text-success" : current ? "border-primary/40 bg-accent text-accent-foreground" : "text-muted-foreground")}>
              {complete ? <Check className="h-3 w-3" /> : current ? <Loader2 className="h-3 w-3 animate-spin" /> : <span className="font-mono text-[10px]">{i + 1}</span>}{s}
            </span>
            {i < STEPS.length - 1 && <span className="h-px w-4 bg-border" />}
          </li>
        );
      })}
    </ol>
  );
}

